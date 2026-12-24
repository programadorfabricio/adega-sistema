"use client";
import { useState, useEffect, useCallback, useRef, useMemo, useDeferredValue } from "react";
import { VENDER_SEM_ESTOQUE, veQuantidadeEstoque, supabase, C, base, fmt, SCHEMA, semEstoque, CARRINHO_LARGO } from "./shared/constants";
import { movimentarEstoque } from "./shared/estoque";
import TrocoCalculator from "./shared/TrocoCalculator";
import { useCaixaAberto } from "./Caixa";
import { inserirItensVenda } from "./shared/custo";
import { FORMAS_PAG, BotoesPagamento, CampoDesconto, PagamentoDividido, calcDesconto, inserirVenda, linhasIniciais, linhasBatem, reajustarLinhas, num } from "./shared/pagamento";
import { useRecarregar } from "./shared/recarregar.mjs";
import { imprimirCupom } from "./shared/cupom";
import EscolherFiado from "./shared/EscolherFiado";
import EscolherDose, { ehSeletorDose, opcoesDose } from "./shared/EscolherDose";
import EscolherEnergetico from "./shared/EscolherEnergetico";
import { ehCombo, opcoesEnergetico, precoComboComEnergetico, nomeItemCombo } from "./shared/combo.mjs";
import { garantirFiado, lancarItensNoFiado } from "./shared/fiado";

// ─── HOOK LEITOR AUTOMÁTICO ───────────────────────────────
function useBarcodeListener(onScan) {
  const buffer = useRef("");
  const timer = useRef(null);

  useEffect(() => {
    const handler = (e) => {
      // Ignora se foco está em input de texto normal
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
        // Se demorar mais de 100ms entre teclas, limpa o buffer (digitação humana)
        timer.current = setTimeout(() => { buffer.current = ""; }, 100);
      }
    };

    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [onScan]);
}

export default function VendaRapida({ setPage, usuario }) {
  const veQtd = veQuantidadeEstoque(usuario);
  const caixaEstado = useCaixaAberto();
  const [produtos, setProdutos] = useState([]);
  const [carrinho, setCarrinho] = useState([]);
  const [busca, setBusca] = useState("");
  const [pagamento, setPagamento] = useState("pix");
  const [sucesso, setSucesso] = useState(false);
  const [loading, setLoading] = useState(false);
  const [scanFeedback, setScanFeedback] = useState(null);
  const [descTipo, setDescTipo] = useState("R$");
  const [descValor, setDescValor] = useState("");
  const [dividir, setDividir] = useState(false);
  const [linhas, setLinhas] = useState([]);
  const [perguntaImprimir, setPerguntaImprimir] = useState(null); // dados da venda recém-finalizada
  const [modalFiado, setModalFiado] = useState(false);
  const [escolhaDose, setEscolhaDose] = useState(null); // { seletor, opcoes }
  const [escolhaCombo, setEscolhaCombo] = useState(null); // { combo, opcoes }
  const [catAberta, setCatAberta] = useState({}); // categorias com "ver todos" aberto
  const [erroFiado, setErroFiado] = useState("");
  const [lancandoFiado, setLancandoFiado] = useState(false);

  const rtTimer = useRef(null);
  const loadProdutos = useCallback(async () => {
    const { data } = await supabase.from("produtos").select("*").eq("ativo", true).order("categoria");
    const unicos = (data || []).filter((p, idx, arr) => arr.findIndex(x => x.id === p.id) === idx);
    setProdutos(unicos);
  }, []);
  useRecarregar(loadProdutos);

  useEffect(() => {
    loadProdutos();
    const channel = supabase.channel("venda-rapida-rt")
      // Uma venda mexe em vários produtos de uma vez: junta os avisos e recarrega uma vez só
      .on("postgres_changes", { event: "*", schema: SCHEMA, table: "produtos" }, () => {
        clearTimeout(rtTimer.current);
        rtTimer.current = setTimeout(loadProdutos, 1500);
      })
      .subscribe();
    return () => { clearTimeout(rtTimer.current); supabase.removeChannel(channel); };
  }, [loadProdutos]);

  const buscaAdiada = useDeferredValue(busca); // a lista grande não trava a digitação/leitor
  const termoBusca = busca.trim().toLowerCase();
  const termoLista = buscaAdiada.trim().toLowerCase();
  const filtrados = useMemo(() => produtos.filter(p => p.nome.toLowerCase().includes(termoLista) || (termoLista && String(p.codigo_barras || "") === termoLista)), [produtos, termoLista]);
  // Leitor bipando com o cursor na busca: Enter adiciona o produto do código (ou o único resultado)
  const enterNaBusca = (e) => {
    if (e.key !== "Enter" || !termoBusca) return;
    e.preventDefault();
    const porCodigo = produtos.find(p => String(p.codigo_barras || "") === termoBusca);
    const porNome = produtos.filter(p => p.nome.toLowerCase().includes(termoBusca));
    const alvo = porCodigo || (porNome.length === 1 ? porNome[0] : null);
    if (alvo) { add(alvo); setBusca(""); }
    else if (/^\d{6,}$/.test(termoBusca)) { setScanFeedback({ tipo: "erro", msg: `Código não encontrado: ${termoBusca}` }); setTimeout(() => setScanFeedback(null), 3000); setBusca(""); }
  };
  const subtotal = carrinho.reduce((a, i) => a + i.subtotal, 0);
  const desconto = calcDesconto(subtotal, descTipo, descValor);
  const total = Math.round((subtotal - desconto) * 100) / 100;
  const pagamentoOk = !dividir || linhasBatem(total, linhas);
  const dinheiroDividido = dividir ? linhas.filter(l => l.forma === "dinheiro").reduce((a, l) => a + num(l.valor), 0) : 0;
  useEffect(() => { if (dividir) setLinhas(ls => reajustarLinhas(total, ls)); }, [total, dividir]);
  const ligarDivisao = (on) => { setDividir(on); if (on) setLinhas(linhasIniciais(total)); };

  const [ultimoAdicionado, setUltimoAdicionado] = useState(null);

  const add = (p, escolha = null) => {
    if (!escolha && ehCombo(p)) {
      const opcoes = opcoesEnergetico(produtos);
      if (opcoes.length) { setEscolhaCombo({ combo: p, opcoes }); return; }
    }
    if (escolha === "normal") escolha = null; // combo como está cadastrado, sem trocar o energético
    if (ehSeletorDose(p)) {
      const opcoes = opcoesDose(p, produtos);
      if (opcoes.length) { setEscolhaDose({ seletor: p, opcoes }); return; }
    }
    const nomeItem = escolha ? nomeItemCombo(p, escolha) : p.nome;
    const precoItem = escolha ? precoComboComEnergetico(p.preco, escolha) : p.preco;
    const chave = escolha ? `${p.id}|${nomeItem}` : p.id;
    const noCarrinho = carrinho.find(i => i.chave === chave);
    if (!semEstoque(p) && !VENDER_SEM_ESTOQUE) {
      const avisar = (msg) => { setScanFeedback({ tipo: "erro", msg }); setTimeout(() => setScanFeedback(null), 4000); };
      if (p.estoque_atual <= 0) return avisar(`${p.nome} está com estoque 0. Lance a quantidade em Estoque → ✏️ Editar.`);
      if (noCarrinho && noCarrinho.quantidade >= p.estoque_atual) return avisar(veQtd ? `${p.nome}: só tem ${p.estoque_atual} no estoque.` : `${p.nome}: não tem mais no estoque.`);
    }
    setCarrinho(c => {
      const ex = c.find(i => i.chave === chave);
      if (ex) return c.map(i => i.chave === chave ? { ...i, quantidade: i.quantidade + 1, subtotal: (i.quantidade + 1) * i.preco_unitario } : i);
      return [...c, { chave, produto_id: p.id, nome_produto: nomeItem, quantidade: 1, preco_unitario: precoItem, subtotal: precoItem,
        ...(escolha ? { energetico: escolha.tipo === "redbull"
          ? { latas: escolha.latas.map(l => ({ produto_id: l.produto.id, quantidade: l.quantidade })) }
          : { produto_id: escolha.produto.id, quantidade: escolha.quantidade } } : {}) }];
    });
    setUltimoAdicionado(nomeItem);
    setTimeout(() => setUltimoAdicionado(null), 1500);
  };

  // Scan automático por código de barras
  const handleScan = useCallback(async (codigo) => {
    setPerguntaImprimir(null); // bipou o próximo produto: não imprime a venda anterior
    const { data: achados } = await supabase.from("produtos").select("*").eq("codigo_barras", codigo).eq("ativo", true).limit(1);
    const data = achados?.[0];
    if (data) {
      add(data);
    } else {
      setScanFeedback({ tipo: "erro", msg: `Código não encontrado: ${codigo}` });
      setTimeout(() => setScanFeedback(null), 2000);
    }
  }, [produtos, carrinho]);

  useBarcodeListener(handleScan);

  const changeQtd = (chave, qtd) => {
    if (qtd < 1) return setCarrinho(c => c.filter(i => i.chave !== chave));
    const item = carrinho.find(i => i.chave === chave);
    const prod = produtos.find(p => p.id === item?.produto_id);
    if (prod && !semEstoque(prod) && qtd > prod.estoque_atual) return;
    setCarrinho(c => c.map(i => i.chave === chave ? { ...i, quantidade: qtd, subtotal: qtd * i.preco_unitario } : i));
  };

  // Carrinho vai pro fiado (aba Fiado das Comandas). Não entra no caixa agora: entra quando o cliente pagar.
  const lancarFiado = async (destino) => {
    if (!carrinho.length) return;
    setLancandoFiado(true); setErroFiado("");
    try {
      const id = await garantirFiado(destino);
      await lancarItensNoFiado(id, carrinho);
      await movimentarEstoque(carrinho, -1);
      setScanFeedback({ tipo: "ok", msg: `Lançado no fiado${destino.nome ? " de " + destino.nome.trim() : ""}: ${fmt(subtotal)}. Veja em Comandas → Fiado.` });
      setTimeout(() => setScanFeedback(null), 4000);
      setCarrinho([]); setDescValor(""); setDividir(false); setModalFiado(false);
    } catch (e) {
      setErroFiado(e.message);
    } finally {
      setLancandoFiado(false);
    }
  };

  const finalizar = async () => {
    if (!carrinho.length || !pagamentoOk) return;
    setLoading(true);
    const pagamentos = dividir ? linhas : [{ forma: pagamento, valor: total }];
    const { venda } = await inserirVenda({ total, desconto, pagamentos });
    if (venda) {
      setPerguntaImprimir({ numero: venda.numero, itens: carrinho, subtotal, desconto, total, pagamentos, data: new Date() });
      await inserirItensVenda(venda.id, carrinho);
      await supabase.from("financeiro").insert({ tipo: "entrada", descricao: desconto > 0 ? `Venda Rápida (desconto ${fmt(desconto)})` : "Venda Rápida", valor: total, categoria: "venda" });
      await movimentarEstoque(carrinho, -1);
    }
    setCarrinho([]); setDescValor(""); setDividir(false); setSucesso(true); setLoading(false);
    setTimeout(() => setSucesso(false), 3000);
  };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
        <div style={base.pageTitle}>⚡ Venda Rápida</div>
        <div style={{ display: "flex", alignItems: "center", gap: 6, background: C.card, border: `1px solid ${C.green}40`, borderRadius: 8, padding: "6px 12px" }}>
          <div style={{ width: 8, height: 8, borderRadius: "50%", background: C.green }} />
          <span style={{ fontSize: 12, color: C.green, fontWeight: 600 }}>Leitor ativo</span>
        </div>
      </div>

      {caixaEstado === "fechado" && (
        <div style={{ ...base.alert(C.accent), justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
          <span>🔒 O caixa está fechado. Abra o caixa pra conferir o dinheiro no fim do dia.</span>
          {setPage && <button style={base.btnSm()} onClick={() => setPage("caixa")}>Abrir caixa</button>}
        </div>
      )}
      {sucesso && <div style={{ ...base.alert(C.green), marginBottom: 16 }}>✅ Venda registrada!</div>}
      {escolhaDose && (
        <EscolherDose seletor={escolhaDose.seletor} opcoes={escolhaDose.opcoes}
          onEscolher={o => { setEscolhaDose(null); add(o); }} onCancelar={() => setEscolhaDose(null)} />
      )}
      {escolhaCombo && (
        <EscolherEnergetico combo={escolhaCombo.combo} opcoes={escolhaCombo.opcoes}
          onEscolher={e => { const combo = escolhaCombo.combo; setEscolhaCombo(null); add(combo, e); }}
          onCancelar={() => setEscolhaCombo(null)} />
      )}
      {modalFiado && (
        <EscolherFiado
          titulo="Pendurar no fiado"
          descricao={<>{carrinho.length} item(ns) · {fmt(subtotal)}{desconto > 0 ? " (o desconto não vale no fiado)" : ""}. O valor entra no caixa quando o cliente pagar.</>}
          textoNovo="Cliente novo no fiado"
          erro={erroFiado}
          carregando={lancandoFiado}
          onConfirmar={lancarFiado}
          onCancelar={() => setModalFiado(false)}
        />
      )}
      {perguntaImprimir && (
        <div style={base.modal} onClick={() => setPerguntaImprimir(null)}>
          <div style={{ ...base.modalBox, maxWidth: 360, textAlign: "center" }} onClick={e => e.stopPropagation()}>
            <div style={{ fontSize: 34, marginBottom: 6 }}>🧾</div>
            <div style={{ fontWeight: 800, fontSize: 18, color: C.text, marginBottom: 4 }}>Venda registrada!</div>
            <div style={{ fontSize: 14, color: C.muted, marginBottom: 18 }}>Total {fmt(perguntaImprimir.total)} · Quer imprimir o comprovante?</div>
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <button style={base.btn(C.green, "#fff")} onClick={() => { imprimirCupom(perguntaImprimir); setPerguntaImprimir(null); }}>🖨️ Imprimir</button>
              <button style={base.btnOutline} onClick={() => setPerguntaImprimir(null)}>Não</button>
            </div>
          </div>
        </div>
      )}
      {scanFeedback && (
        <div style={{ ...base.alert(scanFeedback.tipo === "erro" ? C.red : C.green), marginBottom: 16 }}>
          {scanFeedback.tipo === "erro" ? "❌" : "✅"} {scanFeedback.msg}
        </div>
      )}

      <div className="grid-2col" style={{ display: "grid", gridTemplateColumns: CARRINHO_LARGO ? "1fr minmax(380px, 44%)" : "1fr 320px", gap: 16 }}>
        {/* Produtos */}
        <div>
          <div style={{ ...base.card, marginBottom: 12 }}>
            <input style={base.input} placeholder="🔍 Buscar produto ou bipar código..." value={busca} onChange={e => setBusca(e.target.value)} onKeyDown={enterNaBusca} />
          </div>

          {ultimoAdicionado && (
            <div style={{ background: `${C.green}20`, border: `1px solid ${C.green}50`, borderRadius: 10, padding: "10px 14px", marginBottom: 12, display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: C.green, fontWeight: 600 }}>
              <style>{`@keyframes fadeIn { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: translateY(0); } }`}</style>
              ✅ {ultimoAdicionado} adicionado ao carrinho!
            </div>
          )}
          <div style={{ ...base.card, maxHeight: 520, overflowY: "auto" }}>
            {[...new Set(filtrados.map(p => p.categoria))].map(cat => {
              const todos = filtrados.filter(p => p.categoria === cat);
              if (!todos.length) return null;
              // Sem busca, mostra só os primeiros de cada categoria (a tela abre rápido até em PC simples)
              const LIMITE = 24;
              const itens = termoLista || catAberta[cat] ? todos : todos.slice(0, LIMITE);
              return (
                <div key={cat} style={{ marginBottom: 16 }}>
                  <div style={base.sectionTitle}>📦 {cat}</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(2,1fr)", gap: 8 }}>
                    {itens.map(p => {
                      const qtdCarrinho = carrinho.filter(i => i.produto_id === p.id).reduce((a, i) => a + i.quantidade, 0);
                      const disponivelReal = p.estoque_atual - qtdCarrinho;
                      const livre = semEstoque(p);
                      const esgotado = !livre && disponivelReal <= 0 && !VENDER_SEM_ESTOQUE;
                      return (
                        <button key={p.id} onClick={() => add(p)} disabled={esgotado}
                          style={{ background: esgotado ? C.esgotado : C.card2, border: `1px solid ${C.border}`, borderRadius: 10, padding: "12px 14px", cursor: esgotado ? "not-allowed" : "pointer", textAlign: "left", opacity: esgotado ? 0.5 : 1, position: "relative" }}>
                          {esgotado && <div style={{ position: "absolute", top: 6, right: 8, fontSize: 10, fontWeight: 700, color: "#a855f7", background: "#a855f720", padding: "2px 6px", borderRadius: 4 }}>ESGOTADO</div>}
                          <div style={{ fontSize: 13, fontWeight: 600, color: esgotado ? C.muted : C.text, marginBottom: 2 }}>{p.nome}</div>
                          <div style={{ fontSize: 13, color: esgotado ? C.muted : C.accent, fontWeight: 800 }}>{fmt(p.preco)}</div>
                          {!livre && veQtd && <div style={{ fontSize: 11, color: esgotado ? "#a855f7" : disponivelReal <= p.estoque_minimo ? C.red : C.muted, marginTop: 2 }}>disponível: {Math.max(0, disponivelReal)}</div>}
                        </button>
                      );
                    })}
                  </div>
                  {itens.length < todos.length && (
                    <button style={{ ...base.btnSm(C.card2, C.muted), width: "100%", marginTop: 8 }} onClick={() => setCatAberta(c => ({ ...c, [cat]: true }))}>
                      Ver todos de {cat} ({todos.length})
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>

        {/* Carrinho */}
        <div style={base.card}>
          <div style={base.sectionTitle}>🛒 Carrinho</div>
          {carrinho.length === 0 && <div style={{ color: C.muted, fontSize: 13, textAlign: "center", padding: "32px 0" }}>Selecione produtos ao lado</div>}
          <div style={{ maxHeight: 280, overflowY: "auto", marginBottom: 12 }}>
            {carrinho.map(i => (
              <div key={i.chave} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
                <div style={{ flex: 1, fontSize: 13, color: C.text }}>{i.nome_produto}</div>
                <div style={base.row}>
                  <button onClick={() => changeQtd(i.chave, i.quantidade - 1)} style={{ ...base.btnSm(C.card2, C.muted), border: `1px solid ${C.border}` }}>−</button>
                  <span style={{ fontSize: 14, fontWeight: 700, minWidth: 20, textAlign: "center", color: C.text }}>{i.quantidade}</span>
                  <button onClick={() => changeQtd(i.chave, i.quantidade + 1)} style={{ ...base.btnSm(C.card2, C.muted), border: `1px solid ${C.border}` }}>+</button>
                </div>
                <div style={{ fontSize: 13, color: C.accent, fontWeight: 700, minWidth: 70, textAlign: "right" }}>{fmt(i.subtotal)}</div>
              </div>
            ))}
          </div>
          {carrinho.length > 0 && (
            <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 14 }}>
              <div style={{ marginBottom: 12 }}>
                <CampoDesconto tipo={descTipo} setTipo={setDescTipo} valor={descValor} setValor={setDescValor} />
              </div>
              <div style={{ marginBottom: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <label style={base.label}>Pagamento</label>
                  <button type="button" onClick={() => ligarDivisao(!dividir)} style={{ background: "none", border: "none", color: C.accent, fontSize: 12, fontWeight: 700, cursor: "pointer", marginBottom: 6 }}>
                    {dividir ? "← uma forma só" : "Pagar em 2 formas"}
                  </button>
                </div>
                {dividir
                  ? <PagamentoDividido total={total} linhas={linhas} setLinhas={setLinhas} />
                  : (
                    <BotoesPagamento value={pagamento} onChange={setPagamento} />
                  )}
              </div>
              {!dividir && pagamento === "dinheiro" && <div style={{ marginBottom: 12 }}><TrocoCalculator total={total} /></div>}
              {dividir && dinheiroDividido > 0 && <div style={{ marginBottom: 12 }}><TrocoCalculator total={dinheiroDividido} /></div>}
              {desconto > 0 && (
                <div style={{ fontSize: 13, color: C.muted, marginBottom: 4 }}>
                  <div style={{ display: "flex", justifyContent: "space-between" }}><span>Subtotal</span><span>{fmt(subtotal)}</span></div>
                  <div style={{ display: "flex", justifyContent: "space-between", color: C.red }}><span>Desconto</span><span>− {fmt(desconto)}</span></div>
                </div>
              )}
              <div style={{ display: "flex", justifyContent: "space-between", fontSize: 20, fontWeight: 900, marginBottom: 14, color: C.text }}>
                <span>Total</span><span style={{ color: C.accent }}>{fmt(total)}</span>
              </div>
              <button style={{ ...base.btn(pagamentoOk ? C.green : C.muted, "#fff"), width: "100%", padding: "13px", fontSize: 15, opacity: pagamentoOk ? 1 : 0.5 }} onClick={finalizar} disabled={loading || !pagamentoOk}>
                {loading ? "Registrando..." : "✅ Finalizar Venda"}
              </button>
              <button style={{ ...base.btn(C.card2, C.text), width: "100%", padding: "11px", fontSize: 14, marginTop: 8 }} onClick={() => { setErroFiado(""); setModalFiado(true); }} disabled={loading || lancandoFiado}>
                📒 Pendurar no fiado
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}