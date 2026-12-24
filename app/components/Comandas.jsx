"use client";
import { useState, useEffect, useCallback, useRef } from "react";
import { supabase, C, base, fmt, hora, SCHEMA, MARCA, semEstoque, MOSTRAR_HORARIOS, dataHora, VENDER_SEM_ESTOQUE, veQuantidadeEstoque } from "./shared/constants";
import { movimentarEstoque } from "./shared/estoque";
import EscolherFiado from "./shared/EscolherFiado";
import EscolherDose, { ehSeletorDose, opcoesDose } from "./shared/EscolherDose";
import { juntarComandaNoFiado } from "./shared/fiado";
import TrocoCalculator from "./shared/TrocoCalculator";
import { inserirItensVenda } from "./shared/custo";
import { CampoDesconto, calcDesconto, inserirVenda, reajustarLinhas, num, BotoesPagamento } from "./shared/pagamento";
import { conferirPin, mensagemPin } from "./shared/pin";
import { useRecarregar } from "./shared/recarregar.mjs";

// ─── HOOK LEITOR AUTOMÁTICO ───────────────────────────────
function useBarcodeListener(onScan, ativo) {
  const buffer = useRef("");
  const timer = useRef(null);

  useEffect(() => {
    if (!ativo) return;
    const handler = (e) => {
      const tag = document.activeElement?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (e.key === "Enter") {
        if (buffer.current.length >= 3) onScan(buffer.current);
        buffer.current = "";
        clearTimeout(timer.current);
        return;
      }
      if (e.key.length === 1) {
        buffer.current += e.key;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => { buffer.current = ""; }, 100);
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onScan, ativo]);
}

// ─── MODAL FECHAR CONTA ──────────────────────────────────
function ModalFecharConta({ selected, totalComanda: subtotalComanda, pagamento, setPagamento, loading, onConfirmar, onCancelar }) {
  const [descTipo, setDescTipo] = useState("R$");
  const [descValor, setDescValor] = useState("");
  const desconto = calcDesconto(subtotalComanda, descTipo, descValor);
  const totalComanda = Math.round((subtotalComanda - desconto) * 100) / 100;
  const [modo, setModo] = useState("total");
  const [numPessoas, setNumPessoas] = useState(2);
  const [pessoasPagamento, setPessoasPagamento] = useState([
    { nome: "Pessoa 1", forma: "pix", valor: "" },
    { nome: "Pessoa 2", forma: "pix", valor: "" },
  ]);

  const formas = [
    { value: "pix", label: "PIX", cor: C.blue },
    { value: "dinheiro", label: "Dinheiro", cor: C.green },
    { value: "cartao_debito", label: "Débito", cor: "#a855f7" },
    { value: "cartao_credito", label: "Crédito", cor: "#f97316" },
  ];

  const aplicarDivisao = (n) => {
    setNumPessoas(n);
    const valorIgual = (totalComanda / n).toFixed(2);
    setPessoasPagamento(Array.from({ length: n }, (_, i) => ({
      nome: `Pessoa ${i + 1}`,
      forma: "pix",
      valor: valorIgual,
    })));
  };

  const updatePessoa = (i, campo, val) => {
    setPessoasPagamento(p => {
      const novas = p.map((x, idx) => idx === i ? { ...x, [campo]: val } : x);
      return campo === "valor" && i < novas.length - 1 ? reajustarLinhas(totalComanda, novas) : novas;
    });
  };

  useEffect(() => { if (modo === "dividir") setPessoasPagamento(ps => reajustarLinhas(totalComanda, ps)); }, [totalComanda, modo]);

  const totalDividido = pessoasPagamento.reduce((a, p) => a + num(p.valor), 0);
  const diferenca = totalComanda - totalDividido;
  const podeConfirmar = modo === "total" || Math.abs(diferenca) < 0.01;
  const confirmar = () => onConfirmar({
    desconto,
    pagamentos: modo === "total" ? [{ forma: pagamento, valor: totalComanda }] : pessoasPagamento.map(p => ({ forma: p.forma, valor: p.valor })),
  });
  const dinheiroDividido = pessoasPagamento.filter(p => p.forma === "dinheiro").reduce((a, p) => a + num(p.valor), 0);

  return (
    <div style={base.modal}>
      <div style={{ ...base.modalBox, maxWidth: 520 }}>
        <div style={{ fontWeight: 800, fontSize: 18, color: C.text, marginBottom: 16 }}>💰 Fechar Conta</div>

        {/* Info */}
        <div style={{ background: C.card2, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14, marginBottom: 16, display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <div>
            <div style={{ fontSize: 12, color: C.muted }}>Cliente</div>
            <div style={{ fontWeight: 700 }}>👤 {selected?.nome_cliente}</div>
          </div>
          <div style={{ textAlign: "right" }}>
            <div style={{ fontSize: 12, color: C.muted }}>Total</div>
            {desconto > 0 && <div style={{ fontSize: 13, color: C.muted, textDecoration: "line-through" }}>{fmt(subtotalComanda)}</div>}
            <div style={{ fontSize: 26, fontWeight: 900, color: C.accent }}>{fmt(totalComanda)}</div>
            {desconto > 0 && <div style={{ fontSize: 12, color: C.red, fontWeight: 700 }}>desconto − {fmt(desconto)}</div>}
          </div>
        </div>

        <div style={{ marginBottom: 16 }}>
          <CampoDesconto tipo={descTipo} setTipo={setDescTipo} valor={descValor} setValor={setDescValor} />
        </div>

        {/* Abas */}
        <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
          {[{ id: "total", label: "💳 Pagar Total" }, { id: "dividir", label: "🤝 Dividir / 2 formas" }].map(tab => (
            <button key={tab.id} onClick={() => { setModo(tab.id); if (tab.id === "dividir") aplicarDivisao(2); }} style={{
              flex: 1, padding: "10px", borderRadius: 10,
              border: `2px solid ${modo === tab.id ? C.accent : C.border}`,
              background: modo === tab.id ? C.accentBg : C.card2,
              color: modo === tab.id ? C.accent : C.muted,
              fontWeight: 700, fontSize: 13, cursor: "pointer",
            }}>{tab.label}</button>
          ))}
        </div>

        {/* MODO TOTAL */}
        {modo === "total" && (
          <div style={{ marginBottom: 16 }}>
            <label style={base.label}>Forma de Pagamento</label>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, marginBottom: 16 }}>
              {formas.map(f => (
                <button key={f.value} onClick={() => setPagamento(f.value)} style={{
                  padding: "10px 0", borderRadius: 8, cursor: "pointer", fontWeight: 700, fontSize: 12,
                  border: `2px solid ${pagamento === f.value ? f.cor : C.border}`,
                  background: pagamento === f.value ? `${f.cor}20` : C.card2,
                  color: pagamento === f.value ? f.cor : C.muted,
                }}>{f.label}</button>
              ))}
            </div>
            {pagamento === "dinheiro" && <TrocoCalculator total={totalComanda} />}
          </div>
        )}

        {/* MODO DIVIDIR */}
        {modo === "dividir" && (
          <div style={{ marginBottom: 16 }}>
            <div style={{ marginBottom: 12 }}>
              <div style={{ fontSize: 12, color: C.muted, marginBottom: 8 }}>Quantas pessoas?</div>
              <div style={{ display: "flex", gap: 8 }}>
                {[2, 3, 4, 5, 6].map(n => (
                  <button key={n} onClick={() => aplicarDivisao(n)} style={{
                    flex: 1, padding: "9px 0", borderRadius: 8, cursor: "pointer", fontWeight: 800, fontSize: 15,
                    border: `2px solid ${numPessoas === n ? C.accent : C.border}`,
                    background: numPessoas === n ? C.accentBg : "transparent",
                    color: numPessoas === n ? C.accent : C.muted,
                  }}>{n}</button>
                ))}
              </div>
              <div style={{ fontSize: 11, color: C.muted, marginTop: 6 }}>Uma pessoa pagando em 2 formas (ex.: dinheiro + PIX)? Escolha 2 e ajuste os valores.</div>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: 280, overflowY: "auto", marginBottom: 10 }}>
              {pessoasPagamento.map((p, i) => (
                <div key={i} style={{ background: C.card2, border: `1px solid ${C.border}`, borderRadius: 10, padding: 12 }}>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 100px", gap: 8, alignItems: "end" }}>
                    <div>
                      <label style={base.label}>Nome</label>
                      <input style={base.input} value={p.nome} onChange={e => updatePessoa(i, "nome", e.target.value)} />
                    </div>
                    <div>
                      <label style={base.label}>Pagamento</label>
                      <BotoesPagamento compacto value={p.forma} onChange={v => updatePessoa(i, "forma", v)} />
                    </div>
                    <div>
                      <label style={base.label}>Valor (R$)</label>
                      <input style={base.input} type="number" value={p.valor} onChange={e => updatePessoa(i, "valor", e.target.value)} />
                    </div>
                  </div>
                </div>
              ))}
            </div>

            {dinheiroDividido > 0 && <div style={{ marginBottom: 10 }}><TrocoCalculator total={dinheiroDividido} /></div>}

            {/* Resumo divisão */}
            <div style={{ background: Math.abs(diferenca) < 0.01 ? `${C.green}15` : `${C.red}15`, border: `1px solid ${Math.abs(diferenca) < 0.01 ? C.green : C.red}40`, borderRadius: 10, padding: 12, display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 12 }}>
              <div>
                <div style={{ fontSize: 12, color: C.muted }}>Total dividido</div>
                <div style={{ fontWeight: 800, fontSize: 16, color: C.text }}>{fmt(totalDividido)}</div>
              </div>
              <div style={{ textAlign: "right" }}>
                <div style={{ fontSize: 12, color: C.muted }}>{Math.abs(diferenca) < 0.01 ? "✅ Fechado" : diferenca > 0 ? "⚠️ Faltam" : "⚠️ Excesso"}</div>
                <div style={{ fontWeight: 800, fontSize: 16, color: Math.abs(diferenca) < 0.01 ? C.green : C.red }}>
                  {Math.abs(diferenca) < 0.01 ? "Tudo certo!" : fmt(Math.abs(diferenca))}
                </div>
              </div>
            </div>
          </div>
        )}

        <div style={base.row}>
          <button
            style={{ ...base.btn(podeConfirmar ? C.green : C.muted, "#fff"), flex: 1, padding: "13px", fontSize: 15, opacity: podeConfirmar ? 1 : 0.5 }}
            onClick={podeConfirmar ? confirmar : undefined}
            disabled={loading || !podeConfirmar}
          >
            {loading ? "Processando..." : "✅ Confirmar Pagamento"}
          </button>
          <button style={base.btnOutline} onClick={onCancelar}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}

// ─── FIADO ───────────────────────────────────────────────
const saldoDe = (c, total) => Math.max(0, Number(total ?? c?.total ?? 0) - Number(c?.valor_pago || 0));

// WhatsApp: só números; sem DDI, coloca 55
const numeroWhats = (tel) => {
  const n = String(tel || "").replace(/\D/g, "");
  if (!n) return "";
  return n.length <= 11 ? `55${n}` : n;
};

function linkCobranca(c, itens, total) {
  const saldo = saldoDe(c, total);
  const linhas = itens.map(i => `• ${i.quantidade}x ${i.produtos?.nome || "item"} — ${fmt(i.subtotal)}`).join("\n");
  const pago = Number(c.valor_pago || 0);
  const texto = `Olá, ${c.nome_cliente}! Aqui é da ${MARCA.nome} ${MARCA.emoji}\n\nSeu fiado:\n${linhas}\n\nTotal: ${fmt(total)}` +
    (pago > 0 ? `\nJá pago: ${fmt(pago)}` : "") + `\n*Falta: ${fmt(saldo)}*\n\nQuando puder, acerta com a gente. Obrigado!`;
  return `https://wa.me/${numeroWhats(c.telefone)}?text=${encodeURIComponent(texto)}`;
}

const FORMAS = [
  { value: "pix", label: "PIX", cor: C.blue },
  { value: "dinheiro", label: "Dinheiro", cor: C.green },
  { value: "cartao_debito", label: "Débito", cor: "#a855f7" },
  { value: "cartao_credito", label: "Crédito", cor: "#f97316" },
];

function ModalReceberFiado({ selected, totalComanda, loading, onConfirmar, onCancelar }) {
  const saldo = saldoDe(selected, totalComanda);
  const [valor, setValor] = useState(saldo.toFixed(2));
  const [forma, setForma] = useState("pix");
  const v = Number(String(valor).replace(",", "."));
  const valido = v > 0 && v <= saldo + 0.009;
  const quita = valido && v >= saldo - 0.009;
  return (
    <div style={base.modal}>
      <div style={{ ...base.modalBox, maxWidth: 440 }}>
        <div style={{ fontWeight: 800, fontSize: 18, color: C.text, marginBottom: 16 }}>💵 Receber fiado</div>
        <div style={{ background: C.card2, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14, marginBottom: 16 }}>
          <div style={{ fontWeight: 700, marginBottom: 8 }}>👤 {selected?.nome_cliente}</div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: C.muted }}><span>Total</span><span>{fmt(totalComanda)}</span></div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: C.muted }}><span>Já pago</span><span>{fmt(selected?.valor_pago || 0)}</span></div>
          <div style={{ display: "flex", justifyContent: "space-between", fontSize: 18, fontWeight: 900, color: C.red, marginTop: 6 }}><span>Falta</span><span>{fmt(saldo)}</span></div>
        </div>
        <label style={base.label}>Quanto o cliente está pagando agora? (R$)</label>
        <input style={{ ...base.input, fontSize: 18, fontWeight: 800, marginBottom: 14 }} type="number" step="0.01" value={valor} onChange={e => setValor(e.target.value)} autoFocus />
        <label style={base.label}>Forma de pagamento</label>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8, marginBottom: 14 }}>
          {FORMAS.map(f => (
            <button key={f.value} onClick={() => setForma(f.value)} style={{
              padding: "10px 0", borderRadius: 8, cursor: "pointer", fontWeight: 700, fontSize: 12,
              border: `2px solid ${forma === f.value ? f.cor : C.border}`,
              background: forma === f.value ? `${f.cor}20` : C.card2,
              color: forma === f.value ? f.cor : C.muted,
            }}>{f.label}</button>
          ))}
        </div>
        {valido && <div style={{ ...base.alert(quita ? C.green : C.blue), marginBottom: 14 }}>
          {quita ? "✅ Quita o fiado e fecha a comanda" : `Pagamento parcial — vai faltar ${fmt(saldo - v)}`}
        </div>}
        {!valido && valor !== "" && <div style={{ ...base.alert(C.red), marginBottom: 14 }}>Valor maior que o que falta</div>}
        <div style={base.row}>
          <button style={{ ...base.btn(valido ? C.green : C.muted, "#fff"), flex: 1, padding: 13, opacity: valido ? 1 : 0.5 }} disabled={!valido || loading} onClick={() => onConfirmar(v, forma)}>
            {loading ? "Processando..." : "✅ Confirmar recebimento"}
          </button>
          <button style={base.btnOutline} onClick={onCancelar}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}

function ModalPendurar({ selected, erro, onConfirmar, onCancelar }) {
  const [tel, setTel] = useState(selected?.telefone || "");
  return (
    <div style={base.modal}>
      <div style={{ ...base.modalBox, maxWidth: 400 }}>
        <div style={{ fontWeight: 800, fontSize: 18, color: C.text, marginBottom: 8 }}>📒 {selected?.fiado ? "WhatsApp do cliente" : "Pendurar no fiado"}</div>
        <div style={{ fontSize: 13, color: C.muted, marginBottom: 16 }}>
          {selected?.fiado ? "Pra mandar a cobrança direto pro cliente." : <>A comanda de <strong style={{ color: C.text }}>{selected?.nome_cliente}</strong> sai das mesas e vai pra aba Fiado. Paga quando puder, até em parcelas.</>}
        </div>
        <label style={base.label}>WhatsApp do cliente (opcional)</label>
        <input style={{ ...base.input, marginBottom: 16 }} value={tel} onChange={e => setTel(e.target.value)} placeholder="(19) 99999-9999" inputMode="tel" autoFocus />
        {erro && <div style={{ ...base.alert(C.red), marginBottom: 12 }}>{erro}</div>}
        <div style={base.row}>
          <button style={base.btn()} onClick={() => onConfirmar(tel)}>{selected?.fiado ? "Salvar" : "📒 Pendurar"}</button>
          <button style={base.btnOutline} onClick={onCancelar}>Cancelar</button>
        </div>
      </div>
    </div>
  );
}

// ─── COMANDAS ────────────────────────────────────────────
// Hora do lançamento; se foi em outro dia (fiado), mostra a data também
const quandoLancou = (d) => new Date(d).toDateString() === new Date().toDateString() ? hora(d) : dataHora(d);

export default function Comandas({ usuario }) {
  const veQtd = veQuantidadeEstoque(usuario);
  const [comandas, setComandas] = useState([]);
  const [produtos, setProdutos] = useState([]);
  const [escolhaDose, setEscolhaDose] = useState(null);
  const [selected, setSelected] = useState(null);
  const [itens, setItens] = useState([]);
  // Ordem em que foram lançados (mais antigo primeiro) quando os horários estão ligados
  const itensOrdem = MOSTRAR_HORARIOS ? [...itens].sort((a, b) => String(a.created_at || "").localeCompare(String(b.created_at || ""))) : itens;
  const [modalNova, setModalNova] = useState(false);
  const [modalPedido, setModalPedido] = useState(false);
  const [modalFechar, setModalFechar] = useState(false);
  const [scanFeedback, setScanFeedback] = useState(null);
  const [modalPin, setModalPin] = useState(null); // item a remover
  const [pinDigitado, setPinDigitado] = useState("");
  const [pinErro, setPinErro] = useState("");
  const [aba, setAba] = useState("mesas");            // mesas | fiado
  const [buscaComanda, setBuscaComanda] = useState("");
  const [fiadoNova, setFiadoNova] = useState(false);
  const [telefone, setTelefone] = useState("");
  const [modalReceber, setModalReceber] = useState(false);
  const [modalPendurar, setModalPendurar] = useState(false);
  const [erroFiado, setErroFiado] = useState("");

  const handleScan = useCallback(async (codigo) => {
    if (!selected) return;
    const { data: achados } = await supabase.from("produtos").select("*").eq("codigo_barras", codigo).eq("ativo", true).limit(1);
    const data = achados?.[0];
    if (data) {
      await adicionarItem(data);
    } else {
      setScanFeedback({ tipo: "erro", msg: `Código não encontrado: ${codigo}` });
      setTimeout(() => setScanFeedback(null), 2000);
    }
  }, [selected, produtos, itens]); // eslint-disable-line react-hooks/exhaustive-deps

  useBarcodeListener(handleScan, !!selected);
  const [nomeCliente, setNomeCliente] = useState("");
  const [mesa, setMesa] = useState("");
  const [busca, setBusca] = useState("");
  const [pagamento, setPagamento] = useState("pix");
  const [loading, setLoading] = useState(false);
  const [adicionando, setAdicionando] = useState(false);
  const [ultimoAdicionado, setUltimoAdicionado] = useState(null);
  const atualizandoManual = useRef(false);

  const loadComandas = useCallback(async () => {
    const { data } = await supabase.from("comandas").select("*, comanda_itens(*)").eq("status", "aberta").order("created_at", { ascending: false });
    setComandas(data || []);
  }, []);

  const loadProdutos = useCallback(async () => {
    const { data } = await supabase.from("produtos").select("*").eq("ativo", true).order("categoria");
    setProdutos(data || []);
  }, []);
  useRecarregar(loadComandas);
  useRecarregar(loadProdutos);

  useEffect(() => {
    loadComandas();
    loadProdutos();

    const channel = supabase.channel("comandas-rt")
      .on("postgres_changes", { event: "*", schema: SCHEMA, table: "comandas" }, () => {
        if (!atualizandoManual.current) loadComandas();
      })
      .on("postgres_changes", { event: "*", schema: SCHEMA, table: "comanda_itens" }, () => {
        if (atualizandoManual.current) return;
        loadComandas();
        setSelected(prev => {
          if (prev) {
            supabase.from("comanda_itens").select("*, produtos(nome, preco)").eq("comanda_id", prev.id)
              .then(({ data }) => setItens(data || []));
          }
          return prev;
        });
      })
      .on("postgres_changes", { event: "*", schema: SCHEMA, table: "produtos" }, () => {
        if (!atualizandoManual.current) loadProdutos();
      })
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, [loadComandas, loadProdutos]);

  const abrirComanda = async () => {
    if (!nomeCliente) return;
    const nova = { nome_cliente: nomeCliente, mesa: mesa || null, status: "aberta", total: 0, atendente_nome: usuario?.nome || "—" };
    if (fiadoNova) Object.assign(nova, { fiado: true, telefone: telefone || null, mesa: null });
    const { error } = await supabase.from("comandas").insert(nova);
    if (error) { setErroFiado(fiadoNova ? "O fiado ainda não foi ativado neste sistema. Fale com o suporte." : error.message); return; }
    setNomeCliente(""); setMesa(""); setTelefone(""); setFiadoNova(false); setErroFiado(""); setModalNova(false);
    setAba(fiadoNova ? "fiado" : "mesas");
    loadComandas();
  };

  // Recebe o PIN completo (o estado ainda pode estar com 3 dígitos quando o 4º é digitado)
  const confirmarRemocaoComPin = async (pinCompleto) => {
    if (!modalPin) return;
    const r = await conferirPin(usuario?.id, pinCompleto);
    if (!r.ok) {
      setPinErro(mensagemPin(r));
      setTimeout(() => { setPinErro(""); setPinDigitado(""); }, 1500);
      return;
    }
    await removerItem(modalPin);
    setModalPin(null); setPinDigitado(""); setPinErro("");
  };

  const selecionarComanda = async (c) => {
    setSelected(c);
    const { data } = await supabase.from("comanda_itens").select("*, produtos(nome, preco)").eq("comanda_id", c.id);
    setItens(data || []);
  };

  const adicionarItem = async (produto) => {
    if (!selected || adicionando) return;
    if (ehSeletorDose(produto)) {
      const opcoes = opcoesDose(produto, produtos);
      if (opcoes.length) { setEscolhaDose({ seletor: produto, opcoes }); return; }
    }
    setAdicionando(true);
    atualizandoManual.current = true;

    const { data: prodAtual } = await supabase.from("produtos").select("*").eq("id", produto.id).single();
    if (!prodAtual || (!semEstoque(prodAtual) && !VENDER_SEM_ESTOQUE && prodAtual.estoque_atual <= 0)) { atualizandoManual.current = false; setAdicionando(false); return; }

    // Com horários ligados, cada lançamento vira uma linha própria (guarda a hora de cada pedido)
    const existente = MOSTRAR_HORARIOS ? null : itens.find(i => i.produto_id === produto.id);
    if (existente) {
      await supabase.from("comanda_itens").update({ quantidade: existente.quantidade + 1, subtotal: (existente.quantidade + 1) * Number(produto.preco) }).eq("id", existente.id);
    } else {
      await supabase.from("comanda_itens").insert({ comanda_id: selected.id, produto_id: produto.id, quantidade: 1, preco_unitario: produto.preco, subtotal: produto.preco });
    }

    await movimentarEstoque([{ produto_id: produto.id, quantidade: 1 }], -1);

    const [{ data: itensAtualizados }, { data: produtosAtualizados }] = await Promise.all([
      supabase.from("comanda_itens").select("*, produtos(nome, preco)").eq("comanda_id", selected.id),
      supabase.from("produtos").select("*").eq("ativo", true).order("categoria"),
    ]);

    setItens(itensAtualizados || []);
    setProdutos(produtosAtualizados || []);
    const total = (itensAtualizados || []).reduce((a, i) => a + Number(i.subtotal), 0);
    await supabase.from("comandas").update({ total }).eq("id", selected.id);
    loadComandas();

    // Feedback visual
    setUltimoAdicionado(produto.nome);
    setTimeout(() => setUltimoAdicionado(null), 1500);

    atualizandoManual.current = false;
    setAdicionando(false);
  };

  const removerItem = async (item) => {
    await supabase.from("comanda_itens").delete().eq("id", item.id);
    await movimentarEstoque([{ produto_id: item.produto_id, quantidade: item.quantidade }], +1);
    const { data: itensAtualizados } = await supabase.from("comanda_itens").select("*, produtos(nome, preco)").eq("comanda_id", selected.id);
    setItens(itensAtualizados || []);
    const total = (itensAtualizados || []).reduce((a, i) => a + Number(i.subtotal), 0);
    await supabase.from("comandas").update({ total }).eq("id", selected.id);
    loadComandas();
  };

  const fecharComanda = async ({ desconto = 0, pagamentos } = {}) => {
    if (!selected) return;
    setLoading(true);
    try {
      const subtotal = itens.reduce((a, i) => a + Number(i.subtotal), 0);
      const total = Math.round((subtotal - desconto) * 100) / 100;
      const { venda, forma } = await inserirVenda({ total, desconto, pagamentos: pagamentos || [{ forma: pagamento, valor: total }] });
      if (venda) {
        await inserirItensVenda(venda.id, itens.map(i => ({ produto_id: i.produto_id, nome_produto: i.produtos?.nome || "", quantidade: i.quantidade, preco_unitario: i.preco_unitario, subtotal: i.subtotal })));
        await supabase.from("financeiro").insert({ tipo: "entrada", descricao: `Comanda - ${selected.nome_cliente}${desconto > 0 ? ` (desconto ${fmt(desconto)})` : ""}`, valor: total, categoria: "venda" });
      }
      await supabase.from("comandas").update({ status: "fechada", total, forma_pagamento: forma }).eq("id", selected.id);
      setSelected(null); setItens([]); setModalFechar(false);
      loadComandas();
    } catch (err) {
      console.error("Erro ao fechar comanda:", err);
    } finally {
      setLoading(false);
    }
  };

  const excluirComanda = async (c) => {
    if (c.total > 0 || (c.comanda_itens?.length || 0) > 0) return;
    await supabase.from("comandas").delete().eq("id", c.id);
    if (selected?.id === c.id) { setSelected(null); setItens([]); }
    loadComandas();
  };

  // Fiado: cada pagamento entra como venda (aparece no caixa na forma certa) + entrada no financeiro.
  // No pagamento que quita, a venda leva os itens da comanda (pros relatórios de produtos).
  const receberFiado = async (valor, forma) => {
    if (!selected) return;
    setLoading(true);
    try {
      const total = itens.reduce((a, i) => a + Number(i.subtotal), 0);
      const saldo = saldoDe(selected, total);
      const v = Math.round(Math.min(valor, saldo) * 100) / 100;
      if (v <= 0) return;
      const quitou = v >= saldo - 0.009;
      const { data: venda } = await supabase.from("vendas").insert({ total: v, forma_pagamento: forma, status: "concluida" }).select().single();
      if (venda && quitou && itens.length) {
        await inserirItensVenda(venda.id, itens.map(i => ({ produto_id: i.produto_id, nome_produto: i.produtos?.nome || "", quantidade: i.quantidade, preco_unitario: i.preco_unitario, subtotal: i.subtotal })));
      }
      await supabase.from("financeiro").insert({ tipo: "entrada", descricao: `Fiado - ${selected.nome_cliente}${quitou ? "" : " (parcial)"}`, valor: v, categoria: "venda" });
      const pago = Math.round((Number(selected.valor_pago || 0) + v) * 100) / 100;
      if (quitou) {
        await supabase.from("comandas").update({ status: "fechada", total, valor_pago: pago, forma_pagamento: forma }).eq("id", selected.id);
        setSelected(null); setItens([]);
      } else {
        await supabase.from("comandas").update({ valor_pago: pago }).eq("id", selected.id);
        setSelected({ ...selected, valor_pago: pago });
      }
      setModalReceber(false);
      loadComandas();
    } catch (err) {
      console.error("Erro ao receber fiado:", err);
    } finally {
      setLoading(false);
    }
  };

  // Comanda aberta → fiado: vira um fiado novo ou entra no fiado de quem já deve
  const transferirParaFiado = async (destino) => {
    if (!selected) return;
    if (destino.id) {
      try { await juntarComandaNoFiado(selected.id, destino.id); }
      catch (e) { setErroFiado(e.message); return; }
      setModalPendurar(false); setErroFiado(""); setSelected(null); setItens([]);
      setAba("fiado"); loadComandas();
      return;
    }
    const nome = destino.nome.trim();
    if (nome && nome !== selected.nome_cliente) {
      await supabase.from("comandas").update({ nome_cliente: nome }).eq("id", selected.id);
      setSelected(s => ({ ...s, nome_cliente: nome }));
    }
    return pendurar(destino.telefone);
  };

  const pendurar = async (tel) => {
    if (!selected) return;
    const dados = { fiado: true, telefone: tel || null };
    const { error } = await supabase.from("comandas").update(dados).eq("id", selected.id);
    if (error) { setErroFiado("O fiado ainda não foi ativado neste sistema. Fale com o suporte."); return; }
    setSelected({ ...selected, ...dados });
    setModalPendurar(false); setErroFiado("");
    setAba("fiado");
    loadComandas();
  };

  const abrirModalPedido = async () => {
    const { data } = await supabase.from("produtos").select("*").eq("ativo", true).order("categoria");
    setProdutos(data || []);
    setBusca("");
    setModalPedido(true);
  };

  const imprimirComanda = () => {
    if (!selected) return;
    const total = itens.reduce((a, i) => a + Number(i.subtotal), 0);
    const agora = new Date().toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit" });
    const linhaDiv = "================================";

    const conteudo = `
      <html><head><title>Comanda</title>
      <style>
        * { margin: 0; padding: 0; box-sizing: border-box; }
        body { font-family: 'Courier New', monospace; font-size: 13px; width: 280px; padding: 10px; color: #000; }
        .center { text-align: center; }
        .bold { font-weight: bold; }
        .linha { border-top: 1px dashed #000; margin: 6px 0; }
        .row { display: flex; justify-content: space-between; margin: 3px 0; }
        .total { font-size: 16px; font-weight: bold; }
        @media print { body { width: 100%; } }
      </style></head>
      <body>
        <div class="center bold" style="font-size:16px; margin-bottom:4px;">${MARCA.emoji} ${MARCA.nome}</div>
        <div class="center" style="font-size:11px; margin-bottom:8px;">Sistema de Gestão</div>
        <div class="linha"></div>
        <div class="row"><span>Cliente:</span><span class="bold">${selected.nome_cliente}</span></div>
        ${selected.mesa ? `<div class="row"><span>Mesa:</span><span>${selected.mesa}</span></div>` : ""}
        <div class="row"><span>Data/Hora:</span><span>${agora}</span></div>
        <div class="linha"></div>
        <div class="bold" style="margin-bottom:4px;">ITENS:</div>
        ${itensOrdem.map(i => `
          <div class="row">
            <span>${MOSTRAR_HORARIOS && i.created_at ? hora(i.created_at) + " " : ""}${i.produtos?.nome || i.nome_produto}</span>
            <span>${i.quantidade}x</span>
          </div>
          <div class="row" style="padding-left:10px; color:#444;">
            <span>R$ ${Number(i.preco_unitario).toFixed(2).replace(".", ",")} un</span>
            <span class="bold">R$ ${Number(i.subtotal).toFixed(2).replace(".", ",")}</span>
          </div>
        `).join("")}
        <div class="linha"></div>
        <div class="row total">
          <span>TOTAL:</span>
          <span>R$ ${total.toFixed(2).replace(".", ",")}</span>
        </div>
        <div class="linha"></div>
        <div class="center" style="font-size:11px; margin-top:8px;">Obrigado pela preferência!</div>
      </body></html>
    `;

    const janela = window.open("", "_blank", "width=320,height=600");
    janela.document.write(conteudo);
    janela.document.close();
    janela.focus();
    setTimeout(() => { janela.print(); }, 300);
  };
  const totalComanda = itens.reduce((a, i) => a + Number(i.subtotal), 0);
  const mesas = comandas.filter(c => !c.fiado);
  const fiados = comandas.filter(c => c.fiado);
  const semAcentoC = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const termoComanda = semAcentoC(buscaComanda.trim());
  const soDigitos = buscaComanda.replace(/\D/g, "");
  const lista = (aba === "fiado" ? fiados : mesas).filter(c => !termoComanda
    || semAcentoC(c.nome_cliente).includes(termoComanda)
    || (c.mesa != null && String(c.mesa) === buscaComanda.trim())
    || (soDigitos.length >= 3 && String(c.telefone || "").replace(/\D/g, "").includes(soDigitos)));
  const totalFiado = fiados.reduce((a, c) => a + saldoDe(c), 0);
  const produtosFiltrados = produtos.filter(p => p.nome.toLowerCase().includes(busca.toLowerCase()));

  return (
    <div>
      <div style={{ ...base.row, justifyContent: "space-between", marginBottom: 20 }}>
        <div style={base.pageTitle}>Comandas</div>
        <button style={base.btn()} onClick={() => setModalNova(true)}>+ Nova Comanda</button>
      </div>

      {/* Layout responsivo */}
      <style>{`
        @media (max-width: 768px) {
          .comanda-lista { display: ${selected ? "none" : "block"} !important; }
          .comanda-detalhe { display: ${selected ? "block" : "none"} !important; }
          .comanda-grid { grid-template-columns: 1fr !important; }
          .comanda-table { display: none !important; }
          .comanda-cards { display: flex !important; }
        }
        @media (min-width: 769px) {
          .comanda-cards { display: none !important; }
        }
      `}</style>

      <div className="comanda-grid" style={{ display: "grid", gridTemplateColumns: "280px 1fr", gap: 16 }}>
        {/* Lista */}
        <div className="comanda-lista">
          <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
            {[{ id: "mesas", label: `🍺 Abertas (${mesas.length})` }, { id: "fiado", label: `📒 Fiado (${fiados.length})` }].map(t => (
              <button key={t.id} onClick={() => setAba(t.id)} style={{
                flex: 1, padding: "9px 6px", borderRadius: 10, cursor: "pointer", fontWeight: 700, fontSize: 13,
                border: `2px solid ${aba === t.id ? C.accent : C.border}`,
                background: aba === t.id ? C.accentBg : C.card2,
                color: aba === t.id ? C.accent : C.muted,
              }}>{t.label}</button>
            ))}
          </div>
          <input style={{ ...base.input, marginBottom: 10 }} value={buscaComanda} onChange={e => setBuscaComanda(e.target.value)}
            placeholder={aba === "fiado" ? "🔍 Procurar no fiado (nome ou telefone)" : "🔍 Procurar comanda (nome ou mesa)"} />
          {aba === "fiado" && fiados.length > 0 && (
            <div style={{ ...base.card, marginBottom: 10, padding: "10px 14px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 12, color: C.muted }}>Total a receber</span>
              <span style={{ fontWeight: 900, color: C.red, fontSize: 16 }}>{fmt(totalFiado)}</span>
            </div>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {lista.map(c => (
              <div key={c.id} style={{ ...base.card, cursor: "pointer", borderColor: selected?.id === c.id ? C.accent : C.border, borderWidth: selected?.id === c.id ? 2 : 1 }}>
                <div onClick={() => selecionarComanda(c)} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                  <div>
                    <div style={{ fontWeight: 700, color: C.text, marginBottom: 2 }}>👤 {c.nome_cliente}</div>
                    {c.mesa && <div style={{ fontSize: 12, color: C.muted }}>Mesa {c.mesa}</div>}
                    <div style={{ fontSize: 11, color: C.muted, marginTop: 2 }}>{c.fiado ? new Date(c.created_at).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }) + " · " : ""}{hora(c.created_at)}</div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    {c.fiado ? <>
                      <div style={{ fontWeight: 800, color: C.red, fontSize: 16 }}>{fmt(saldoDe(c))}</div>
                      <div style={{ fontSize: 11, color: C.muted }}>{Number(c.valor_pago) > 0 ? `pagou ${fmt(c.valor_pago)}` : "falta"}</div>
                    </> : <>
                      <div style={{ fontWeight: 800, color: C.accent, fontSize: 16 }}>{fmt(c.total)}</div>
                      <div style={{ fontSize: 11, color: C.muted }}>{c.comanda_itens?.length || 0} itens</div>
                    </>}
                  </div>
                </div>
                <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 8 }}>
                  {(c.total > 0 || (c.comanda_itens?.length || 0) > 0) ? (
                    <div style={{ fontSize: 11, color: C.muted }}>⚠️ Remova os itens para excluir</div>
                  ) : (
                    <button style={{ ...base.btnSm(C.red, "#fff"), fontSize: 11 }} onClick={(e) => { e.stopPropagation(); excluirComanda(c); }}>🗑️ Excluir</button>
                  )}
                </div>
              </div>
            ))}
            {lista.length === 0 && <div style={{ ...base.card, textAlign: "center", color: C.muted, fontSize: 13, padding: 32 }}>{termoComanda ? `Nada encontrado para "${buscaComanda.trim()}"` : aba === "fiado" ? "Ninguém pendurado 🙌" : "Nenhuma comanda aberta"}</div>}
          </div>
        </div>

        {/* Detalhe */}
        <div className="comanda-detalhe">
          {selected ? (
            <div style={{ ...base.card, marginBottom: 16 }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
                <div>
                  <button onClick={() => setSelected(null)} style={{ background: "transparent", border: "none", color: C.muted, fontSize: 12, cursor: "pointer", marginBottom: 4, display: "block" }}>← Voltar</button>
                  <div style={{ fontWeight: 800, fontSize: 18, color: C.text }}>👤 {selected.nome_cliente} {selected.fiado && <span style={{ ...base.tag(C.red), fontSize: 11, verticalAlign: "middle" }}>FIADO</span>}</div>
                  {selected.fiado && <div style={{ fontSize: 12, color: C.muted, cursor: "pointer" }} onClick={() => { setErroFiado(""); setModalPendurar(true); }}>📱 {selected.telefone || "adicionar WhatsApp"} ✏️</div>}
                  {selected.mesa && <div style={{ fontSize: 13, color: C.muted }}>Mesa {selected.mesa}</div>}
                  {selected.atendente_nome && <div style={{ fontSize: 12, color: C.muted }}>Aberta por: {selected.atendente_nome}</div>}
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button style={base.btn(C.blue, "#fff")} onClick={abrirModalPedido}>+ Adicionar Item</button>
                  {selected && (
                    <div style={{ display: "flex", alignItems: "center", gap: 6, background: C.card, border: `1px solid ${C.green}40`, borderRadius: 8, padding: "6px 12px" }}>
                      <div style={{ width: 8, height: 8, borderRadius: "50%", background: C.green }} />
                      <span style={{ fontSize: 12, color: C.green, fontWeight: 600 }}>Leitor ativo</span>
                    </div>
                  )}
                  <button style={base.btn("#6366f1", "#fff")} onClick={imprimirComanda}>🖨️ Imprimir</button>
                  {selected.fiado ? <>
                    <button style={base.btn("#25D366", "#fff")} onClick={() => window.open(linkCobranca(selected, itens, totalComanda), "_blank")}>📲 Cobrar</button>
                    <button style={base.btn(C.green, "#fff")} onClick={() => setModalReceber(true)} disabled={saldoDe(selected, totalComanda) <= 0}>💵 Receber</button>
                  </> : <>
                    <button style={base.btn(C.card2, C.text)} onClick={() => { setErroFiado(""); setModalPendurar(true); }}>📒 Pendurar</button>
                    <button style={base.btn(C.green, "#fff")} onClick={() => setModalFechar(true)}>✅ Fechar Conta</button>
                  </>}
                </div>
              </div>

              {/* Cards mobile */}
              <div className="comanda-cards" style={{ flexDirection: "column", gap: 10, display: "none" }}>
                {itensOrdem.map(i => (
                  <div key={i.id} style={{ background: C.card2, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 600, fontSize: 14, color: C.text, marginBottom: 2 }}>{i.produtos?.nome || "—"}</div>
                      <div style={{ fontSize: 12, color: C.muted }}>{i.quantidade}x · {fmt(i.preco_unitario)}{MOSTRAR_HORARIOS && i.created_at ? ` · 🕒 ${quandoLancou(i.created_at)}` : ""}</div>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
                      <span style={{ fontWeight: 800, color: C.accent, fontSize: 15 }}>{fmt(i.subtotal)}</span>
                      <button style={base.btnSm(C.red, "#fff")} onClick={() => { setModalPin(i); setPinDigitado(""); }}>✕</button>
                    </div>
                  </div>
                ))}
                {itens.length === 0 && <div style={{ color: C.muted, textAlign: "center", padding: 20, fontSize: 13 }}>Nenhum item ainda</div>}
              </div>

              {/* Tabela desktop */}
              <table className="comanda-table" style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead>
                  <tr>
                    {MOSTRAR_HORARIOS && <th style={base.th}>Lançado</th>}
                    <th style={base.th}>Produto</th>
                    <th style={base.th}>Qtd</th>
                    <th style={base.th}>Unit.</th>
                    <th style={base.th}>Subtotal</th>
                    <th style={base.th}></th>
                  </tr>
                </thead>
                <tbody>
                  {itensOrdem.map(i => (
                    <tr key={i.id}>
                      {MOSTRAR_HORARIOS && <td style={{ ...base.td, color: C.muted, whiteSpace: "nowrap" }}>{i.created_at ? quandoLancou(i.created_at) : "—"}</td>}
                      <td style={base.td}>{i.produtos?.nome || "—"}</td>
                      <td style={base.td}>{i.quantidade}</td>
                      <td style={base.td}>{fmt(i.preco_unitario)}</td>
                      <td style={{ ...base.td, color: C.accent, fontWeight: 700 }}>{fmt(i.subtotal)}</td>
                      <td style={base.td}><button style={base.btnSm(C.red, "#fff")} onClick={() => { setModalPin(i); setPinDigitado(""); }}>✕</button></td>
                    </tr>
                  ))}
                  {itens.length === 0 && <tr><td colSpan={MOSTRAR_HORARIOS ? 6 : 5} style={{ ...base.td, color: C.muted, textAlign: "center" }}>Nenhum item ainda</td></tr>}
                </tbody>
              </table>

              {itens.length > 0 && (
                <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16, paddingTop: 16, borderTop: `1px solid ${C.border}` }}>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ fontSize: 22, fontWeight: 900 }}>Total: <span style={{ color: C.accent }}>{fmt(totalComanda)}</span></div>
                    {selected.fiado && Number(selected.valor_pago) > 0 && <div style={{ fontSize: 14, color: C.muted, marginTop: 4 }}>Já pago: {fmt(selected.valor_pago)}</div>}
                    {selected.fiado && <div style={{ fontSize: 18, fontWeight: 900, color: C.red, marginTop: 2 }}>Falta: {fmt(saldoDe(selected, totalComanda))}</div>}
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div style={{ ...base.card, textAlign: "center", color: C.muted, fontSize: 13, padding: 60 }}>
              Selecione uma comanda ao lado
            </div>
          )}
        </div>
      </div>

      {scanFeedback && (
        <div style={{ ...base.alert(scanFeedback.tipo === "erro" ? C.red : C.green), marginBottom: 16 }}>
          {scanFeedback.tipo === "erro" ? "❌" : "✅"} {scanFeedback.msg}
        </div>
      )}

      {/* Modal PIN para remover item */}
      {modalPin && (
        <div style={base.modal}>
          <div style={{ ...base.modalBox, maxWidth: 340 }}>
            <div style={{ fontWeight: 800, fontSize: 18, color: C.text, marginBottom: 8 }}>🔒 Confirmar Remoção</div>
            <div style={{ fontSize: 13, color: C.muted, marginBottom: 16 }}>Digite seu PIN para remover <strong style={{ color: C.text }}>{modalPin.produtos?.nome}</strong></div>
            <div style={{ display: "flex", justifyContent: "center", gap: 14, marginBottom: 16 }}>
              {[0,1,2,3].map(i => (
                <div key={i} style={{ width: 14, height: 14, borderRadius: "50%", background: i < pinDigitado.length ? C.accent : "transparent", border: `2px solid ${i < pinDigitado.length ? C.accent : C.border}` }} />
              ))}
            </div>
            {pinErro && <div style={{ ...base.alert(C.red), marginBottom: 12, justifyContent: "center" }}>{pinErro}</div>}
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 8, marginBottom: 12 }}>
              {[1,2,3,4,5,6,7,8,9].map(n => (
                <button key={n} onClick={() => { if (pinDigitado.length < 4) { const novo = pinDigitado + n; setPinDigitado(novo); if (novo.length === 4) { setTimeout(() => confirmarRemocaoComPin(novo), 100); } } }} style={{ ...base.btn(C.card2, C.text), border: `1px solid ${C.border}`, fontSize: 18, padding: "14px" }}>{n}</button>
              ))}
              <div />
              <button onClick={() => { if (pinDigitado.length < 4) { const novo = pinDigitado + "0"; setPinDigitado(novo); if (novo.length === 4) { setTimeout(() => confirmarRemocaoComPin(novo), 100); } } }} style={{ ...base.btn(C.card2, C.text), border: `1px solid ${C.border}`, fontSize: 18, padding: "14px" }}>0</button>
              <button onClick={() => setPinDigitado(p => p.slice(0,-1))} style={{ ...base.btn(C.card2, C.muted), border: `1px solid ${C.border}`, fontSize: 16, padding: "14px" }}>⌫</button>
            </div>
            <button style={{ ...base.btnOutline, width: "100%" }} onClick={() => { setModalPin(null); setPinDigitado(""); setPinErro(""); }}>Cancelar</button>
          </div>
        </div>
      )}

      {/* Modal Nova Comanda */}
      {modalNova && (
        <div style={base.modal}>
          <div style={base.modalBox}>
            <div style={{ fontWeight: 800, fontSize: 18, color: C.text, marginBottom: 20 }}>Nova Comanda</div>
            <div style={{ marginBottom: 14 }}>
              <label style={base.label}>Nome do Cliente *</label>
              <input style={base.input} value={nomeCliente} onChange={e => setNomeCliente(e.target.value)} placeholder="Ex: João, Mesa 3..." autoFocus />
            </div>
            <label style={{ display: "flex", gap: 10, alignItems: "center", fontSize: 14, marginBottom: 14, cursor: "pointer", background: fiadoNova ? `${C.red}15` : C.card2, border: `1px solid ${fiadoNova ? C.red : C.border}`, borderRadius: 10, padding: "10px 12px" }}>
              <input type="checkbox" checked={fiadoNova} onChange={e => setFiadoNova(e.target.checked)} />
              <span>📒 <strong>Fiado</strong> — cliente paga depois</span>
            </label>
            {fiadoNova ? (
              <div style={{ marginBottom: 20 }}>
                <label style={base.label}>WhatsApp do cliente (opcional, pra cobrar)</label>
                <input style={base.input} value={telefone} onChange={e => setTelefone(e.target.value)} placeholder="(19) 99999-9999" inputMode="tel" />
              </div>
            ) : (
              <div style={{ marginBottom: 20 }}>
                <label style={base.label}>Mesa (opcional)</label>
                <input style={base.input} value={mesa} onChange={e => setMesa(e.target.value)} placeholder="Ex: 1, 2, 3..." />
              </div>
            )}
            {erroFiado && <div style={{ ...base.alert(C.red), marginBottom: 12 }}>{erroFiado}</div>}
            <div style={base.row}>
              <button style={base.btn()} onClick={abrirComanda}>{fiadoNova ? "Abrir Fiado" : "Abrir Comanda"}</button>
              <button style={base.btnOutline} onClick={() => { setModalNova(false); setErroFiado(""); }}>Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Adicionar Item */}
      {modalPedido && (
        <div style={base.modal}>
          <div style={{ ...base.modalBox, maxWidth: 560 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
              <div style={{ fontWeight: 800, fontSize: 18, color: C.text }}>Adicionar Item</div>
              <button style={base.btnSm(C.card2, C.muted)} onClick={() => setModalPedido(false)}>✕ Fechar</button>
            </div>

            {/* Toast de confirmação */}
            {ultimoAdicionado && (
              <div style={{ background: `${C.green}20`, border: `1px solid ${C.green}50`, borderRadius: 10, padding: "10px 14px", marginBottom: 12, display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: C.green, fontWeight: 600, animation: "fadeIn 0.2s ease" }}>
                <style>{`@keyframes fadeIn { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }`}</style>
                ✅ {ultimoAdicionado} adicionado!
              </div>
            )}
            <input style={{ ...base.input, marginBottom: 16 }} value={busca} onChange={e => setBusca(e.target.value)} placeholder="🔍 Buscar produto..." autoFocus />
            {[...new Set(produtosFiltrados.map(p => p.categoria))].map(cat => {
              const itenscat = produtosFiltrados.filter(p => p.categoria === cat);
              if (!itenscat.length) return null;
              return (
                <div key={cat} style={{ marginBottom: 14 }}>
                  <div style={base.sectionTitle}>📦 {cat}</div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                    {itenscat.map(p => {
                      const livre = semEstoque(p);
                      const esgotado = !livre && p.estoque_atual <= 0 && !VENDER_SEM_ESTOQUE;
                      return (
                        <button key={p.id}
                          onClick={() => !esgotado && adicionarItem(p)}
                          style={{ background: esgotado ? C.esgotado : C.card2, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px", cursor: esgotado ? "not-allowed" : "pointer", textAlign: "left", opacity: esgotado ? 0.5 : 1, position: "relative" }}>
                          {esgotado && <div style={{ position: "absolute", top: 6, right: 8, fontSize: 10, fontWeight: 700, color: "#a855f7", background: "#a855f720", padding: "2px 6px", borderRadius: 4 }}>ESGOTADO</div>}
                          {adicionando && ultimoAdicionado === null && <div style={{ position: "absolute", top: 6, right: 8, fontSize: 10, fontWeight: 700, color: C.accent, background: `${C.accent}20`, padding: "2px 6px", borderRadius: 4 }}>...</div>}
                          <div style={{ fontSize: 13, fontWeight: 600, color: esgotado ? C.muted : C.text, marginBottom: 2 }}>{p.nome}</div>
                          <div style={{ fontSize: 13, color: esgotado ? C.muted : C.accent, fontWeight: 800 }}>{fmt(p.preco)}</div>
                          {!livre && veQtd && <div style={{ fontSize: 11, color: esgotado ? "#a855f7" : p.estoque_atual <= p.estoque_minimo ? C.red : C.muted, marginTop: 2 }}>estoque: {p.estoque_atual}</div>}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Modal Fechar Conta */}
      {modalFechar && (
        <ModalFecharConta
          selected={selected}
          totalComanda={totalComanda}
          pagamento={pagamento}
          setPagamento={setPagamento}
          loading={loading}
          onConfirmar={fecharComanda}
          onCancelar={() => setModalFechar(false)}
        />
      )}

      {modalReceber && selected && (
        <ModalReceberFiado
          selected={selected}
          totalComanda={totalComanda}
          loading={loading}
          onConfirmar={receberFiado}
          onCancelar={() => setModalReceber(false)}
        />
      )}

      {escolhaDose && (
        <EscolherDose seletor={escolhaDose.seletor} opcoes={escolhaDose.opcoes}
          onEscolher={o => { setEscolhaDose(null); adicionarItem(o); }} onCancelar={() => setEscolhaDose(null)} />
      )}
      {modalPendurar && selected && !selected.fiado && (
        <EscolherFiado
          titulo="Passar pro fiado"
          descricao={<>A comanda de <strong style={{ color: C.text }}>{selected.nome_cliente}</strong> ({fmt(totalComanda)}) sai das abertas e vai pra aba Fiado.</>}
          textoNovo="Fiado novo com esta comanda"
          nomeSugerido={selected.nome_cliente}
          telefoneSugerido={selected.telefone || ""}
          excluirId={selected.id}
          erro={erroFiado}
          onConfirmar={transferirParaFiado}
          onCancelar={() => { setModalPendurar(false); setErroFiado(""); }}
        />
      )}
      {modalPendurar && selected && selected.fiado && (
        <ModalPendurar
          selected={selected}
          erro={erroFiado}
          onConfirmar={pendurar}
          onCancelar={() => { setModalPendurar(false); setErroFiado(""); }}
        />
      )}
    </div>
  );
}