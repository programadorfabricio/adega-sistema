"use client";
import { useState, useEffect, useCallback, useRef, useDeferredValue, useMemo } from "react";
import CadernoCodigos, { imprimirFolha, abrirFolhaEmAba } from "./CadernoCodigos";
import { codigoInterno } from "./shared/codigos.mjs";
import { supabase, C, base, fmt, SCHEMA, semEstoque, resumoNomes, PEDIDO_ONLINE } from "./shared/constants";
import { temVolume, textoGarrafa, unidadeFracao } from "./shared/estoque";
import { custoDoProduto, margem } from "./shared/custo";
import { useRecarregar } from "./shared/recarregar.mjs";

// ─── LEITOR DE CÓDIGO DE BARRAS ──────────────────────────
function BarcodeScanner({ onFound, onClose, produtos = [], onVinculou }) {
  const [codigoManual, setCodigoManual] = useState("");
  const [resultado, setResultado] = useState(null);
  const [erro, setErro] = useState("");
  const [naoAchado, setNaoAchado] = useState("");   // código bipado que não está em nenhum produto
  const [buscaVinc, setBuscaVinc] = useState("");
  const [ok, setOk] = useState("");
  const inputRef = useRef(null);
  const semAcento = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const candidatos = buscaVinc.trim().length < 2 ? [] : produtos
    .filter(p => p.ativo !== false && semAcento(p.nome).includes(semAcento(buscaVinc.trim())))
    .sort((a, b) => (a.codigo_barras ? 1 : 0) - (b.codigo_barras ? 1 : 0)).slice(0, 12);

  // Código novo → grava no produto escolhido e já fica pronto pra bipar o próximo
  const vincular = async (p) => {
    const { error } = await supabase.from("produtos").update({ codigo_barras: naoAchado }).eq("id", p.id);
    if (error) { setErro("Não salvou: " + error.message); return; }
    setOk(`✅ Código ${naoAchado} agora é de "${p.nome}". Pode bipar o próximo.`);
    setNaoAchado(""); setBuscaVinc(""); setErro(""); setCodigoManual("");
    onVinculou?.();
    setTimeout(() => inputRef.current?.focus(), 50);
  };

  useEffect(() => {
    if (inputRef.current) inputRef.current.focus();
  }, []);

  const buscarPorCodigo = async (codigo) => {
    if (!codigo) return;
    const { data: achados } = await supabase.from("produtos").select("*").eq("codigo_barras", codigo).eq("ativo", true).limit(1);
    const data = achados?.[0];
    setOk("");
    if (data) {
      setResultado(data);
      setErro(""); setNaoAchado("");
    } else {
      setResultado(null);
      setErro("");
      setNaoAchado(codigo.trim());
      setBuscaVinc("");
    }
  };

  const handleKeyDown = (e) => {
    if (e.key === "Enter") buscarPorCodigo(codigoManual);
  };

  return (
    <div style={base.modal}>
      <div style={{ ...base.modalBox, maxWidth: 460 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 20 }}>
          <div style={{ fontWeight: 800, fontSize: 18, color: C.text }}>📷 Leitor de Código de Barras</div>
          <button style={base.btnSm(C.card2, C.muted)} onClick={onClose}>✕</button>
        </div>

        <div style={{ background: C.card2, border: `1px solid ${C.border}`, borderRadius: 12, padding: 16, marginBottom: 16 }}>
          <div style={{ fontSize: 12, color: C.muted, marginBottom: 8 }}>
            Aponte o leitor de código de barras ou digite o código abaixo
          </div>
          <div style={base.row}>
            <input
              ref={inputRef}
              style={{ ...base.input, flex: 1 }}
              value={codigoManual}
              onChange={e => setCodigoManual(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder="Código de barras..."
            />
            <button style={base.btn()} onClick={() => buscarPorCodigo(codigoManual)}>Buscar</button>
          </div>
        </div>

        {erro && <div style={base.alert(C.red)}>{erro}</div>}
        {ok && <div style={base.alert(C.green)}>{ok}</div>}

        {naoAchado && (
          <div style={{ background: C.card2, border: `1px solid ${C.accent}`, borderRadius: 12, padding: 14, marginBottom: 16 }}>
            <div style={{ fontSize: 13, color: C.text, marginBottom: 8 }}>
              O código <strong>{naoAchado}</strong> ainda não está em nenhum produto. <strong>De qual produto ele é?</strong>
            </div>
            <input style={{ ...base.input, marginBottom: 8 }} autoFocus value={buscaVinc} onChange={e => setBuscaVinc(e.target.value)} placeholder="Digite parte do nome (ex.: red label)" />
            <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 240, overflowY: "auto" }}>
              {candidatos.map(p => (
                <button key={p.id} style={{ ...base.btnSm(C.card, C.text), textAlign: "left", display: "flex", justifyContent: "space-between", gap: 8 }} onClick={() => vincular(p)}>
                  <span>{p.nome}</span>
                  <span style={{ fontSize: 11, color: p.codigo_barras ? C.muted : C.accent }}>{p.codigo_barras ? "troca o código" : "sem código"}</span>
                </button>
              ))}
              {buscaVinc.trim().length >= 2 && candidatos.length === 0 && <div style={{ fontSize: 12, color: C.muted }}>Nenhum produto com esse nome. Cadastre em + Novo Produto.</div>}
            </div>
          </div>
        )}

        {resultado && (
          <div style={{ background: `${C.green}15`, border: `1px solid ${C.green}40`, borderRadius: 12, padding: 16, marginBottom: 16 }}>
            <div style={{ fontSize: 12, color: C.green, marginBottom: 8, fontWeight: 700 }}>✅ Produto encontrado!</div>
            <div style={{ fontWeight: 700, color: C.text, marginBottom: 4 }}>{resultado.nome}</div>
            <div style={{ fontSize: 13, color: C.muted }}>Estoque atual: <strong style={{ color: C.accent }}>{resultado.estoque_atual} {resultado.unidade}</strong></div>
            <div style={{ fontSize: 13, color: C.muted }}>Preço: <strong style={{ color: C.accent }}>{fmt(resultado.preco)}</strong></div>
            <div style={base.row}>
              <button style={{ ...base.btn(C.green, "#fff"), marginTop: 12 }} onClick={() => { onFound(resultado); onClose(); }}>
                + Dar Entrada no Estoque
              </button>
            </div>
          </div>
        )}

        <div style={{ fontSize: 12, color: C.muted, textAlign: "center" }}>
          Leitor USB funciona automaticamente ao bipar o produto
        </div>
      </div>
    </div>
  );
}

export default function Estoque() {
  const [produtos, setProdutos] = useState([]);
  const [categorias, setCategorias] = useState([]);
  const [form, setForm] = useState({ nome: "", categoria: "", preco: "", estoque_atual: "", estoque_minimo: "5", unidade: "un", codigo_barras: "", controla_estoque: true });
  const [showForm, setShowForm] = useState(false);
  const [showCaderno, setShowCaderno] = useState(false);
  const [copiasEtiqueta, setCopiasEtiqueta] = useState(1);
  const [juntar, setJuntar] = useState(null);      // { busca, alvo } — juntar um repetido neste produto
  const [msgJuntar, setMsgJuntar] = useState("");
  const [entradaModal, setEntradaModal] = useState(null);
  const [qtdEntrada, setQtdEntrada] = useState("");
  const [editModal, setEditModal] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [erroEdit, setErroEdit] = useState("");
  const [conflitoBarras, setConflitoBarras] = useState(null); // { id, nome } do produto que já tem o código
  const [receita, setReceita] = useState([]);          // [{ insumo_id, quantidade }]
  const [temReceitas, setTemReceitas] = useState(true); // false se a tabela ainda não existe
  const [erroForm, setErroForm] = useState("");
  const [showScanner, setShowScanner] = useState(false);
  const [busca, setBusca] = useState("");
  const [limite, setLimite] = useState(80); // linhas desenhadas; o resto aparece no "Mostrar mais"
  const buscaAdiada = useDeferredValue(busca);
  const rtTimer = useRef(null);
  const [filtroCat, setFiltroCat] = useState("todas");
  const [filtroStatus, setFiltroStatus] = useState("todos");

  const [receitasTodas, setReceitasTodas] = useState({}); // { produto_id: [{ insumo_id, quantidade }] }

  const load = useCallback(async () => {
    const { data } = await supabase.from("produtos").select("*").eq("ativo", true).order("categoria");
    setProdutos(data || []);
    const { data: ins, error } = await supabase.from("produto_insumos").select("produto_id, insumo_id, quantidade");
    const r = {};
    if (!error) (ins || []).forEach(x => { (r[x.produto_id] ||= []).push(x); });
    setReceitasTodas(r);
  }, []);
  useRecarregar(load);

  const loadCategorias = useCallback(async () => {
    const { data } = await supabase.from("categorias").select("*").order("nome");

    const unicas = data
      ? data.filter((c, i, arr) => arr.findIndex(x => x.nome === c.nome) === i)
      : [];

    setCategorias(unicas);
    if (unicas.length > 0) setForm(f => ({ ...f, categoria: f.categoria || unicas[0].nome }));
  }, []);

  useEffect(() => {
    load();
    loadCategorias();
    const channel = supabase.channel("estoque-rt")
      .on("postgres_changes", { event: "*", schema: SCHEMA, table: "produtos" }, () => { clearTimeout(rtTimer.current); rtTimer.current = setTimeout(load, 1500); })
      .on("postgres_changes", { event: "*", schema: SCHEMA, table: "categorias" }, loadCategorias)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, [load, loadCategorias]);

  // Custo e lucro (só depois do custo-lucro.sql)
  const temCustos = produtos.some(p => "preco_custo" in p);
  const porId = Object.fromEntries(produtos.map(p => [p.id, p]));
  const custoDe = (p) => custoDoProduto(p, receitasTodas[p.id], porId);
  const numOuNull = (v) => (v === "" || v === null || v === undefined || isNaN(Number(String(v).replace(",", ".")))) ? null : Number(String(v).replace(",", "."));
  const linhaLucro = (preco, custo, receita) => {
    if (custo === null) return <div style={{ fontSize: 11, color: C.muted }}>{receita ? "custo: falta o custo de algum item da receita" : "sem custo cadastrado"}</div>;
    const m = margem(preco, custo);
    return <div style={{ fontSize: 11, color: m !== null && m < 0.15 ? C.red : C.green }}>custo {fmt(custo)} · lucro {fmt(Number(preco) - custo)}{m !== null ? ` (${Math.round(m * 100)}%)` : ""}</div>;
  };

  const controlados = produtos.filter(p => !semEstoque(p));
  const esgotados = controlados.filter(p => p.estoque_atual === 0);
  const baixos = controlados.filter(p => p.estoque_atual > 0 && p.estoque_atual <= p.estoque_minimo);

  const semAcento = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  const termo = semAcento(buscaAdiada.trim());
  const listaToda = useMemo(() => produtos.filter(p => {
    if (termo && !semAcento(p.nome).includes(termo) && !String(p.codigo_barras || "").includes(buscaAdiada.trim())) return false;
    if (filtroCat !== "todas" && p.categoria !== filtroCat) return false;
    if (filtroStatus === "esgotado") return !semEstoque(p) && p.estoque_atual === 0;
    if (filtroStatus === "baixo") return !semEstoque(p) && p.estoque_atual > 0 && p.estoque_atual <= p.estoque_minimo;
    if (filtroStatus === "ok") return semEstoque(p) || p.estoque_atual > p.estoque_minimo;
    return true;
  }), [produtos, termo, buscaAdiada, filtroCat, filtroStatus]);
  useEffect(() => { setLimite(80); }, [termo, filtroCat, filtroStatus]);
  const lista = listaToda.slice(0, limite);

  const salvar = async () => {
    if (!form.nome || !form.preco) return;
    const { data: existente } = await supabase.from("produtos").select("id").eq("nome", form.nome).eq("ativo", true).single();
    if (existente) { setErroForm(`Já existe um produto com o nome "${form.nome}".`); return; }
    setErroForm("");
    const novo = { ...form, preco: Number(form.preco), estoque_atual: Number(form.estoque_atual || 0), estoque_minimo: Number(form.estoque_minimo || 0) };
    if ("preco_custo" in novo) novo.preco_custo = numOuNull(novo.preco_custo);
    await supabase.from("produtos").insert(novo);
    setForm({ nome: "", categoria: categorias[0]?.nome || "", preco: "", estoque_atual: "", estoque_minimo: "5", unidade: "un", codigo_barras: "", controla_estoque: true });
    setShowForm(false); load();
  };

  const entradaEstoque = async () => {
    if (!qtdEntrada || !entradaModal) return;
    await supabase.from("produtos").update({ estoque_atual: entradaModal.estoque_atual + Number(qtdEntrada) }).eq("id", entradaModal.id);
    await supabase.from("estoque_movimentacoes").insert({ produto_id: entradaModal.id, tipo: "entrada", quantidade: Number(qtdEntrada), motivo: "reposição manual" });
    setEntradaModal(null); setQtdEntrada(""); load();
  };

  const abrirEdicao = async (p) => {
    setEditModal(p);
    setEditForm({ nome: p.nome, categoria: p.categoria, preco: p.preco, estoque_atual: p.estoque_atual ?? 0, estoque_minimo: p.estoque_minimo, unidade: p.unidade, controla_estoque: p.controla_estoque !== false, ...("volume_ml" in p ? { volume_ml: p.volume_ml ?? "" } : {}), ...("fracao_unidade" in p ? { fracao_unidade: unidadeFracao(p) } : {}), ...("preco_custo" in p ? { preco_custo: p.preco_custo ?? "" } : {}), ...("codigo_barras" in p ? { codigo_barras: p.codigo_barras ?? "" } : {}), ...("fora_cardapio" in p ? { fora_cardapio: !!p.fora_cardapio } : {}) });
    setErroEdit(""); setConflitoBarras(null); setJuntar(null); setMsgJuntar("");
    setReceita([]);
    const { data, error } = await supabase.from("produto_insumos").select("insumo_id, quantidade").eq("produto_id", p.id);
    setTemReceitas(!error);
    setReceita((data || []).map(r => ({ insumo_id: r.insumo_id, quantidade: r.quantidade })));
  };

  // Repetido → este produto fica, o outro some: soma o estoque, herda o código se este não tiver,
  // receitas (combos/doses) que usavam o outro passam a usar este. Histórico de vendas fica como está.
  const juntarRepetido = async (outro) => {
    const este = editModal;
    if (!este || !outro || este.id === outro.id) return;
    const somaEstoque = (Number(este.estoque_atual) || 0) + (Number(outro.estoque_atual) || 0);
    const codigoEste = String(editForm.codigo_barras || este.codigo_barras || "").trim();
    const codigoOutro = String(outro.codigo_barras || "").trim();
    // 1) tira o código do outro primeiro (pode ser único no banco)
    const { error: e1 } = await supabase.from("produtos").update({ ativo: false, codigo_barras: null }).eq("id", outro.id);
    if (e1) { setMsgJuntar("Não deu pra juntar: " + e1.message); return; }
    const novos = { estoque_atual: somaEstoque };
    if (!codigoEste && codigoOutro) novos.codigo_barras = codigoOutro;
    const { error: e2 } = await supabase.from("produtos").update(novos).eq("id", este.id);
    if (e2) { setMsgJuntar("Não deu pra juntar: " + e2.message); return; }
    if ((Number(outro.estoque_atual) || 0) > 0)
      await supabase.from("estoque_movimentacoes").insert({ produto_id: este.id, tipo: "entrada", quantidade: Number(outro.estoque_atual), motivo: `juntou repetido: ${outro.nome}` });
    await supabase.from("produto_insumos").update({ insumo_id: este.id }).eq("insumo_id", outro.id);
    setEditForm(f => ({ ...f, estoque_atual: somaEstoque, ...(novos.codigo_barras ? { codigo_barras: novos.codigo_barras } : {}) }));
    setEditModal(m => ({ ...m, estoque_atual: somaEstoque, ...(novos.codigo_barras ? { codigo_barras: novos.codigo_barras } : {}) }));
    setConflitoBarras(null); setErroEdit("");
    setMsgJuntar(`✅ "${outro.nome}" foi juntado aqui${(Number(outro.estoque_atual) || 0) > 0 ? ` (+${outro.estoque_atual} no estoque)` : ""}${codigoOutro && !codigoEste ? " e o código dele veio junto" : codigoOutro && codigoEste && codigoOutro !== codigoEste ? `. O código dele (${codigoOutro}) foi descartado` : ""}.`);
    setJuntar(null);
    load();
  };

  const salvarEdicao = async (moverCodigo = null) => {
    if (!editModal) return;
    setConflitoBarras(null);
    const dados = { ...editForm, preco: Number(editForm.preco), estoque_minimo: Number(editForm.estoque_minimo) };
    const qtdNova = Math.max(0, Math.floor(Number(String(editForm.estoque_atual ?? "").replace(",", "."))));
    const qtdAntiga = Number(editModal.estoque_atual) || 0;
    if (dados.controla_estoque !== false && String(editForm.estoque_atual ?? "").trim() !== "" && !isNaN(qtdNova)) dados.estoque_atual = qtdNova;
    else delete dados.estoque_atual;
    if (dados.estoque_atual === qtdAntiga) delete dados.estoque_atual; // não mexeu: não sobrescreve venda feita enquanto editava
    if ("volume_ml" in dados) dados.volume_ml = Number(dados.volume_ml) > 0 ? Number(dados.volume_ml) : null;
    if ("preco_custo" in dados) dados.preco_custo = numOuNull(dados.preco_custo);
    if ("codigo_barras" in dados) {
      dados.codigo_barras = String(dados.codigo_barras || "").trim() || null;
      if (dados.codigo_barras) {
        const { data: outro } = await supabase.from("produtos").select("id, nome, ativo").eq("codigo_barras", dados.codigo_barras).neq("id", editModal.id).limit(1);
        if (outro?.length) {
          if (moverCodigo && moverCodigo === outro[0].id) {
            const { error: errMover } = await supabase.from("produtos").update({ codigo_barras: null }).eq("id", outro[0].id);
            if (errMover) { setErroEdit("Não foi possível tirar o código do outro produto: " + errMover.message); return; }
          } else if (outro[0].ativo) {
            setConflitoBarras({ id: outro[0].id, nome: outro[0].nome }); return;
          } else {
            await supabase.from("produtos").update({ codigo_barras: null }).eq("id", outro[0].id); // produto desativado: libera o código
          }
        }
      }
    }
    setErroEdit("");
    const { error: erroUpd } = await supabase.from("produtos").update(dados).eq("id", editModal.id);
    if (erroUpd) { setErroEdit("Não foi possível salvar: " + erroUpd.message); return; }
    if ("estoque_atual" in dados && dados.estoque_atual !== qtdAntiga) {
      const diff = dados.estoque_atual - qtdAntiga;
      await supabase.from("estoque_movimentacoes").insert({ produto_id: editModal.id, tipo: diff > 0 ? "entrada" : "saida", quantidade: Math.abs(diff), motivo: "ajuste manual (editar)" });
    }
    if (temReceitas) {
      await supabase.from("produto_insumos").delete().eq("produto_id", editModal.id);
      const linhas = receita.filter(r => r.insumo_id && Number(r.quantidade) > 0 && r.insumo_id !== editModal.id)
        .map(r => ({ produto_id: editModal.id, insumo_id: r.insumo_id, quantidade: Number(r.quantidade) }));
      if (linhas.length) await supabase.from("produto_insumos").insert(linhas);
    }
    setEditModal(null); load();
  };

  const desativar = async (id) => {
    await supabase.from("produtos").update({ ativo: false }).eq("id", id);
    load();
  };

  // Estilo das <option> para forçar cores corretas em todos os navegadores
  const optionStyle = { background: C.card2, color: C.text };

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 20, flexWrap: "wrap", gap: 10 }}>
        <div style={base.pageTitle}>Estoque</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button style={base.btn(C.blue, "#fff")} onClick={() => setShowScanner(true)}>📷 Bipar Produto</button>
          <button style={base.btn(C.card2, C.text)} onClick={() => setShowCaderno(true)}>🏷️ Caderno de códigos</button>
          <button style={base.btn()} onClick={() => setShowForm(!showForm)}>+ Novo Produto</button>
        </div>
      </div>
      {showCaderno && <CadernoCodigos produtos={produtos.filter(p => p.ativo !== false)} onFechar={() => setShowCaderno(false)} onAtualizou={load} />}

      {showScanner && (
        <BarcodeScanner
          onFound={(produto) => setEntradaModal(produto)}
          onClose={() => setShowScanner(false)}
         produtos={produtos} onVinculou={load} />
      )}

      {esgotados.length > 0 && <div style={base.alert("#a855f7")}>🚫 <strong>{esgotados.length} esgotado(s):</strong> {resumoNomes(esgotados)}</div>}
      {baixos.length > 0 && <div style={base.alert(C.red)}>⚠️ <strong>{baixos.length} estoque baixo:</strong> {resumoNomes(baixos)}</div>}

      {showForm && (
        <div style={{ ...base.card, marginBottom: 16 }}>
          <div style={base.sectionTitle}>Novo Produto</div>
          <div className="grid-3col" style={{ display: "grid", gridTemplateColumns: "repeat(3,1fr)", gap: 12, marginBottom: 14 }}>
            {[
              { label: "Nome *", key: "nome", type: "text", placeholder: "Ex: Heineken 600ml" },
              { label: "Preço (R$) *", key: "preco", type: "number", placeholder: "0,00" },
              ...(temCustos ? [{ label: "Custo (R$) · quanto você paga", key: "preco_custo", type: "number", placeholder: "0,00" }] : []),
              { label: "Estoque Atual", key: "estoque_atual", type: "number", placeholder: "0" },
              { label: "Estoque Mínimo", key: "estoque_minimo", type: "number", placeholder: "5" },
              { label: "Unidade", key: "unidade", type: "text", placeholder: "un, kg, l..." },
              { label: "Código de Barras", key: "codigo_barras", type: "text", placeholder: "Bipe ou digite..." },
            ].map(f => (
              <div key={f.key}>
                <label style={base.label}>{f.label}</label>
                <input style={base.input} type={f.type} placeholder={f.placeholder} value={form[f.key] ?? ""} onChange={e => setForm({ ...form, [f.key]: e.target.value })} />
              </div>
            ))}
            <div style={{ display: "flex", alignItems: "flex-end" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, color: C.text, fontSize: 13, cursor: "pointer", paddingBottom: 10 }}>
                <input type="checkbox" checked={form.controla_estoque !== false} onChange={e => setForm({ ...form, controla_estoque: e.target.checked })} />
                Controlar estoque <span style={{ color: C.muted, fontSize: 11 }}>(desmarque pra copão, drinks e combos)</span>
              </label>
            </div>
            <div>
              <label style={base.label}>Categoria</label>
              <select style={base.select} value={form.categoria} onChange={e => setForm({ ...form, categoria: e.target.value })}>
                {categorias.map(c => (
                  <option key={c.id} value={c.nome} style={optionStyle}>{c.nome}</option>
                ))}
              </select>
            </div>
          </div>
          <div style={base.row}>
            <button style={base.btn(C.green, "#fff")} onClick={salvar}>Salvar</button>
            <button style={base.btnOutline} onClick={() => { setShowForm(false); setErroForm(""); }}>Cancelar</button>
          </div>
          {erroForm && <div style={{ ...base.alert(C.red), marginTop: 12, marginBottom: 0 }}>⚠️ {erroForm}</div>}
        </div>
      )}

      {/* Modal Entrada */}
      {entradaModal && (
        <div style={base.modal}>
          <div style={base.modalBox}>
            <div style={{ fontWeight: 800, fontSize: 18, color: C.text, marginBottom: 6 }}>Entrada de Estoque</div>
            <div style={{ fontSize: 13, color: C.muted, marginBottom: 16 }}>{entradaModal.nome} · Atual: {entradaModal.estoque_atual}</div>
            <label style={base.label}>Quantidade a adicionar</label>
            <input style={{ ...base.input, marginBottom: 16 }} type="number" value={qtdEntrada} onChange={e => setQtdEntrada(e.target.value)} placeholder="Ex: 24" autoFocus />
            <div style={base.row}>
              <button style={base.btn(C.green, "#fff")} onClick={entradaEstoque}>Confirmar</button>
              <button style={base.btnOutline} onClick={() => { setEntradaModal(null); setQtdEntrada(""); }}>Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Editar */}
      {editModal && (
        <div style={base.modal}>
          <div style={base.modalBox}>
            <div style={{ fontWeight: 800, fontSize: 18, color: C.text, marginBottom: 20 }}>✏️ Editar Produto</div>
            {(erroEdit || conflitoBarras) && <div style={{ ...base.alert(C.red), marginBottom: 14 }}>⚠️ {erroEdit || "Não salvou: o código de barras já está em outro produto (veja embaixo do campo do código)."}</div>}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 14 }}>
              <div style={{ gridColumn: "1 / -1" }}>
                <label style={base.label}>Nome</label>
                <input style={base.input} value={editForm.nome} onChange={e => setEditForm({ ...editForm, nome: e.target.value })} />
              </div>
              <div>
                <label style={base.label}>Preço (R$)</label>
                <input style={base.input} type="number" value={editForm.preco} onChange={e => setEditForm({ ...editForm, preco: e.target.value })} />
              </div>
              {"preco_custo" in editForm && (
                <div style={{ gridColumn: "1 / -1" }}>
                  {editForm.controla_estoque === false && receita.some(r => r.insumo_id) ? (() => {
                    const c = custoDoProduto({}, receita.filter(r => r.insumo_id && Number(r.quantidade) > 0), porId);
                    return (<div style={{ background: C.card2, border: `1px solid ${C.border}`, borderRadius: 10, padding: "10px 12px" }}>
                      <div style={{ fontSize: 12, color: C.muted, marginBottom: 2 }}>Custo calculado pela receita</div>
                      {linhaLucro(editForm.preco, c, true)}
                    </div>);
                  })() : (<>
                    <label style={base.label}>Custo (R$) · quanto você paga {editForm.volume_ml ? (editForm.fracao_unidade === "un" ? "no fardo inteiro" : "na garrafa inteira") : "por unidade"}</label>
                    <input style={base.input} type="number" placeholder="0,00" value={editForm.preco_custo} onChange={e => setEditForm({ ...editForm, preco_custo: e.target.value })} />
                    {numOuNull(editForm.preco_custo) !== null && <div style={{ marginTop: 4 }}>{linhaLucro(editForm.preco, numOuNull(editForm.preco_custo), false)}</div>}
                  </>)}
                </div>
              )}
              {editForm.controla_estoque !== false && (
                <div>
                  <label style={base.label}>Quantidade em estoque</label>
                  <input style={base.input} type="number" min="0" inputMode="numeric" value={editForm.estoque_atual} onChange={e => setEditForm({ ...editForm, estoque_atual: e.target.value })} />
                </div>
              )}
              <div>
                <label style={base.label}>Estoque Mínimo</label>
                <input style={base.input} type="number" value={editForm.estoque_minimo} onChange={e => setEditForm({ ...editForm, estoque_minimo: e.target.value })} />
              </div>
            <div style={{ display: "flex", alignItems: "flex-end" }}>
                <label style={{ display: "flex", alignItems: "center", gap: 8, color: C.text, fontSize: 13, cursor: "pointer", paddingBottom: 10 }}>
                  <input type="checkbox" checked={editForm.controla_estoque !== false} onChange={e => setEditForm({ ...editForm, controla_estoque: e.target.checked })} />
                  Controlar estoque <span style={{ color: C.muted, fontSize: 11 }}>(desmarque pra copão, drinks e combos)</span>
                </label>
              </div>
              {PEDIDO_ONLINE && "fora_cardapio" in editForm && (
                <div style={{ display: "flex", alignItems: "flex-end" }}>
                  <label style={{ display: "flex", alignItems: "center", gap: 8, color: C.text, fontSize: 13, cursor: "pointer", paddingBottom: 10 }}>
                    <input type="checkbox" checked={!editForm.fora_cardapio} onChange={e => setEditForm({ ...editForm, fora_cardapio: !e.target.checked })} />
                    Aparece no cardápio online <span style={{ color: C.muted, fontSize: 11 }}>(desmarque pra bala, dose etc.)</span>
                  </label>
                </div>
              )}
              <div>
                <label style={base.label}>Categoria</label>
                <select style={base.select} value={editForm.categoria} onChange={e => setEditForm({ ...editForm, categoria: e.target.value })}>
                  {categorias.map(c => (
                    <option key={c.id} value={c.nome} style={optionStyle}>{c.nome}</option>
                  ))}
                </select>
              </div>
              <div>
                <label style={base.label}>Unidade</label>
                <input style={base.input} value={editForm.unidade} onChange={e => setEditForm({ ...editForm, unidade: e.target.value })} />
              </div>
              {"codigo_barras" in editForm && (
                <div style={{ gridColumn: "1 / -1" }}>
                  <label style={base.label}>Código de Barras</label>
                  <input style={base.input} inputMode="numeric" placeholder="Bipe ou digite..." value={editForm.codigo_barras} onChange={e => setEditForm({ ...editForm, codigo_barras: e.target.value })} onKeyDown={e => { if (e.key === "Enter") e.preventDefault(); }} />
                  <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
                    {!String(editForm.codigo_barras || "").trim() ? (
                      <button type="button" style={base.btnSm(C.card2, C.text)} onClick={() => setEditForm(f => ({ ...f, codigo_barras: codigoInterno() }))}>🏷️ Gerar código pra este produto</button>
                    ) : (<>
                      <button type="button" style={base.btnSm(C.card2, C.text)}
                        onClick={() => imprimirFolha(Array.from({ length: Math.min(30, Math.max(1, Number(copiasEtiqueta) || 1)) }, () => ({ nome: editForm.nome, preco: editForm.preco, codigo_barras: String(editForm.codigo_barras).trim() })))}>
                        🖨️ Imprimir etiqueta
                      </button>
                      <input type="number" min="1" max="30" value={copiasEtiqueta} onChange={e => setCopiasEtiqueta(e.target.value)} style={{ ...base.input, width: 64, padding: "6px 8px" }} title="Quantas etiquetas" />
                      <span style={{ fontSize: 11, color: C.muted }}>cópias</span>
                      <button type="button" style={base.btnSm(C.card2, C.muted)} title="Se a visualização de impressão falhar"
                        onClick={() => { if (!abrirFolhaEmAba(Array.from({ length: Math.min(30, Math.max(1, Number(copiasEtiqueta) || 1)) }, () => ({ nome: editForm.nome, preco: editForm.preco, codigo_barras: String(editForm.codigo_barras).trim() })))) alert("O navegador bloqueou a aba nova. Libere pop-ups pra este site."); }}>
                        📄 Abrir em outra aba
                      </button>
                    </>)}
                  </div>
                  {String(editForm.codigo_barras || "").trim() !== String(editModal.codigo_barras || "").trim() && (
                    <div style={{ fontSize: 11, color: C.accent, marginTop: 4 }}>Código novo: clique em Salvar pra ele valer no caixa.</div>
                  )}
                  {conflitoBarras && (
                    <div style={{ ...base.alert(C.red), marginTop: 8, marginBottom: 0 }}>
                      ⚠️ Esse código já está no produto <strong>"{conflitoBarras.nome}"</strong>.
                      <div style={{ display: "flex", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
                        <button style={base.btnSm(C.accent, "#000")} onClick={() => salvarEdicao(conflitoBarras.id)}>Passar o código pra este produto</button>
                        <button style={base.btnSm(C.card2, C.text)} onClick={() => { const o = produtos.find(p => p.id === conflitoBarras.id); if (o) juntarRepetido(o); }}>É o mesmo produto: juntar os dois</button>
                        <button style={base.btnSm(C.card, C.text)} onClick={() => { setConflitoBarras(null); setEditForm(f => ({ ...f, codigo_barras: editModal.codigo_barras ?? "" })); }}>Cancelar</button>
                      </div>
                    </div>
                  )}
                </div>
              )}
              {"volume_ml" in editForm && editForm.controla_estoque !== false && (
                <div style={{ gridColumn: "1 / -1" }}>
                  <label style={base.label}>Vende fracionado? <span style={{ color: C.muted }}>· garrafa usada em dose (ex.: 1000 ml) ou fardo vendido em latas (ex.: 12 un)</span></label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <input style={{ ...base.input, flex: 2 }} type="number" placeholder={editForm.fracao_unidade === "un" ? "ex.: 12" : "ex.: 1000"} value={editForm.volume_ml} onChange={e => setEditForm({ ...editForm, volume_ml: e.target.value })} />
                    {"fracao_unidade" in editForm && (
                      <select style={{ ...base.select, flex: 1 }} value={editForm.fracao_unidade} onChange={e => setEditForm({ ...editForm, fracao_unidade: e.target.value })}>
                        <option value="ml" style={optionStyle}>ml (dose)</option>
                        <option value="un" style={optionStyle}>un (latas)</option>
                      </select>
                    )}
                  </div>
                </div>
              )}
            </div>
            {temReceitas && editForm.controla_estoque === false && (
              <div style={{ background: C.card2, border: `1px solid ${C.border}`, borderRadius: 12, padding: 14, marginBottom: 14 }}>
                <div style={{ fontWeight: 700, fontSize: 14, color: C.text, marginBottom: 2 }}>🧪 O que este produto usa (baixa no estoque)</div>
                <div style={{ fontSize: 12, color: C.muted, marginBottom: 10 }}>Ex.: Copão Red Label usa 150 ml de Red Label; Heineken lata usa 1 un do fardo. A cada venda o sistema desconta da garrafa ou do fardo aberto e, quando acaba, baixa 1 do estoque.</div>
                {receita.map((r, idx) => {
                  const ins = produtos.find(p => p.id === r.insumo_id);
                  return (
                    <div key={idx} style={{ display: "flex", gap: 8, marginBottom: 8, alignItems: "center" }}>
                      <select style={{ ...base.select, flex: 2 }} value={r.insumo_id || ""} onChange={e => setReceita(rs => rs.map((x, i) => i === idx ? { ...x, insumo_id: e.target.value } : x))}>
                        <option value="" style={optionStyle}>Escolha o produto…</option>
                        {produtos.filter(p => !semEstoque(p) && p.id !== editModal.id).map(p => <option key={p.id} value={p.id} style={optionStyle}>{p.nome}{temVolume(p) ? ` (${p.volume_ml} ${unidadeFracao(p)})` : ""}</option>)}
                      </select>
                      <input style={{ ...base.input, flex: 1, minWidth: 70 }} type="number" placeholder={ins && temVolume(ins) ? unidadeFracao(ins) : "qtd"} value={r.quantidade} onChange={e => setReceita(rs => rs.map((x, i) => i === idx ? { ...x, quantidade: e.target.value } : x))} />
                      <span style={{ fontSize: 12, color: C.muted, width: 22 }}>{ins && temVolume(ins) ? unidadeFracao(ins) : "un"}</span>
                      <button style={base.btnSm(C.red, "#fff")} onClick={() => setReceita(rs => rs.filter((_, i) => i !== idx))}>✕</button>
                    </div>
                  );
                })}
                {receita.some(r => { const ins = produtos.find(p => p.id === r.insumo_id); return ins && !temVolume(ins) && Number(r.quantidade) % 1 !== 0; }) &&
                  <div style={{ fontSize: 12, color: C.red, marginBottom: 8 }}>Pra produto sem volume em ml, use quantidade inteira (ex.: 1 lata). Pra dose, coloque o volume da garrafa no cadastro dela.</div>}
                <button style={base.btnSm(C.card, C.accent)} onClick={() => setReceita(rs => [...rs, { insumo_id: "", quantidade: "" }])}>+ Adicionar item</button>
              </div>
            )}
            <div style={{ borderTop: `1px solid ${C.border}`, paddingTop: 12, marginBottom: 14 }}>
              {msgJuntar && <div style={{ ...base.alert(msgJuntar.startsWith("✅") ? C.green : C.red), marginBottom: 8 }}>{msgJuntar}</div>}
              {!juntar ? (
                <button style={base.btnSm(C.card2, C.text)} onClick={() => setJuntar({ busca: "" })}>🔀 Tem um repetido deste produto? Juntar aqui</button>
              ) : (
                <div style={{ background: C.card2, border: `1px solid ${C.border}`, borderRadius: 10, padding: 12 }}>
                  <div style={{ fontSize: 12, color: C.muted, marginBottom: 8 }}>
                    Escolha o repetido. <strong style={{ color: C.text }}>Este produto fica</strong>; o outro é desativado, o estoque dele soma aqui e o código dele vem junto se este não tiver.
                  </div>
                  <input style={{ ...base.input, marginBottom: 8 }} autoFocus value={juntar.busca} onChange={e => setJuntar({ busca: e.target.value })} placeholder="Nome do repetido (ex.: lucky azul)" />
                  <div style={{ display: "flex", flexDirection: "column", gap: 4, maxHeight: 200, overflowY: "auto" }}>
                    {juntar.busca.trim().length >= 2 && produtos
                      .filter(p => p.id !== editModal.id && p.nome.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").includes(juntar.busca.trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")))
                      .slice(0, 10).map(p => (
                        <button key={p.id} style={{ ...base.btnSm(C.card, C.text), textAlign: "left", display: "flex", justifyContent: "space-between", gap: 8 }}
                          onClick={() => { if (window.confirm(`Juntar "${p.nome}" em "${editModal.nome}"?\n\n"${p.nome}" vai ser desativado e o estoque dele (${p.estoque_atual ?? 0}) soma aqui.`)) juntarRepetido(p); }}>
                          <span>{p.nome}</span>
                          <span style={{ fontSize: 11, color: C.muted }}>estoque {p.estoque_atual ?? 0}{p.codigo_barras ? " · tem código" : ""}</span>
                        </button>
                      ))}
                  </div>
                  <button style={{ ...base.btnSm(C.card, C.muted), marginTop: 8 }} onClick={() => setJuntar(null)}>Cancelar</button>
                </div>
              )}
            </div>
            <div style={base.row}>
              <button style={base.btn(C.green, "#fff")} onClick={() => salvarEdicao()}>Salvar</button>
              <button style={base.btnOutline} onClick={() => setEditModal(null)}>Cancelar</button>
            </div>
          </div>
        </div>
      )}

      {/* Tabela desktop / Cards mobile */}
      <div style={base.card}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
          <input style={{ ...base.input, flex: 2, minWidth: 200 }} placeholder="🔍 Buscar produto pelo nome ou código..." value={busca} onChange={e => setBusca(e.target.value)} />
          <select style={{ ...base.select, flex: 1, minWidth: 150 }} value={filtroCat} onChange={e => setFiltroCat(e.target.value)}>
            <option value="todas" style={optionStyle}>Todas as categorias</option>
            {[...new Set(produtos.map(p => p.categoria).filter(Boolean))].sort().map(c => <option key={c} value={c} style={optionStyle}>{c}</option>)}
          </select>
          <select style={{ ...base.select, flex: 1, minWidth: 150 }} value={filtroStatus} onChange={e => setFiltroStatus(e.target.value)}>
            <option value="todos" style={optionStyle}>Todos os status</option>
            <option value="esgotado" style={optionStyle}>🚫 Esgotados</option>
            <option value="baixo" style={optionStyle}>⚠️ Estoque baixo</option>
            <option value="ok" style={optionStyle}>✅ OK</option>
          </select>
        </div>
        {(busca || filtroCat !== "todas" || filtroStatus !== "todos") && (
          <div style={{ fontSize: 12, color: C.muted, marginBottom: 10 }}>
            {lista.length} de {produtos.length} produtos ·{" "}
            <button onClick={() => { setBusca(""); setFiltroCat("todas"); setFiltroStatus("todos"); }} style={{ background: "transparent", border: "none", color: C.accent, cursor: "pointer", fontSize: 12, padding: 0 }}>limpar filtros</button>
          </div>
        )}
        <style>{`
          @media (max-width: 768px) { .estoque-table { display: none !important; } .estoque-cards { display: flex !important; } }
          @media (min-width: 769px) { .estoque-cards { display: none !important; } }
        `}</style>

        {/* Cards mobile */}
        <div className="estoque-cards" style={{ flexDirection: "column", gap: 10, display: "none" }}>
          {lista.map(p => {
            const livre = semEstoque(p);
            const esgotado = !livre && p.estoque_atual === 0;
            const baixo = !livre && !esgotado && p.estoque_atual <= p.estoque_minimo;
            const statusCor = livre ? C.blue : esgotado ? "#a855f7" : baixo ? C.red : C.green;
            const statusLabel = livre ? "🍹 Sem controle" : esgotado ? "🚫 Esgotado" : baixo ? "⚠️ Baixo" : "✅ OK";
            return (
              <div key={p.id} style={{ background: C.card2, border: `1px solid ${C.border}`, borderRadius: 12, padding: "14px 16px" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 10 }}>
                  <div>
                    <div style={{ fontWeight: 700, color: C.text, fontSize: 14, marginBottom: 4 }}>{p.nome}</div>
                    <div style={{ display: "flex", gap: 8 }}>
                      <span style={base.tag(C.accent)}>{p.categoria}</span>
                      <span style={base.tag(statusCor)}>{statusLabel}</span>
                    </div>
                  </div>
                  <div style={{ textAlign: "right" }}>
                    <div style={{ color: C.accent, fontWeight: 800, fontSize: 16 }}>{fmt(p.preco)}</div>
                    {temCustos && linhaLucro(p.preco, custoDe(p), !!receitasTodas[p.id]?.length)}
                    <div style={{ color: esgotado ? "#a855f7" : C.text, fontWeight: 700, fontSize: 13 }}>{livre ? "—" : `${p.estoque_atual} ${p.unidade}`}</div>
                    {textoGarrafa(p) && <div style={{ color: C.muted, fontSize: 11 }}>{textoGarrafa(p)}</div>}
                  </div>
                </div>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button style={base.btnSm(C.blue, "#fff")} onClick={() => abrirEdicao(p)}>✏️ Editar</button>
                  <button style={base.btnSm()} onClick={() => setEntradaModal(p)}>+ Entrada</button>
                  <button style={base.btnSm(C.red, "#fff")} onClick={() => desativar(p.id)}>Remover</button>
                </div>
              </div>
            );
          })}
          {lista.length === 0 && <div style={{ color: C.muted, textAlign: "center", padding: 32, fontSize: 13 }}>{produtos.length ? "Nenhum produto encontrado" : "Nenhum produto cadastrado"}</div>}
        </div>

        {/* Tabela desktop */}
        <table className="estoque-table" style={{ width: "100%", borderCollapse: "collapse" }}>
          <thead>
            <tr>
              <th style={base.th}>Produto</th>
              <th style={base.th}>Categoria</th>
              <th style={base.th}>Preço</th>
              <th style={base.th}>Estoque</th>
              <th style={base.th}>Mínimo</th>
              <th style={base.th}>Status</th>
              <th style={base.th}>Ações</th>
            </tr>
          </thead>
          <tbody>
            {lista.map(p => {
              const livre = semEstoque(p);
              const esgotado = !livre && p.estoque_atual === 0;
              const baixo = !livre && !esgotado && p.estoque_atual <= p.estoque_minimo;
              const statusCor = livre ? C.blue : esgotado ? "#a855f7" : baixo ? C.red : C.green;
              const statusLabel = livre ? "🍹 Sem controle" : esgotado ? "🚫 Esgotado" : baixo ? "⚠️ Baixo" : "✅ OK";
              return (
                <tr key={p.id}>
                  <td style={base.td}>{p.nome}</td>
                  <td style={base.td}><span style={base.tag(C.accent)}>{p.categoria}</span></td>
                  <td style={{ ...base.td, color: C.accent, fontWeight: 700 }}>{fmt(p.preco)}{temCustos && linhaLucro(p.preco, custoDe(p), !!receitasTodas[p.id]?.length)}</td>
                  <td style={{ ...base.td, fontWeight: 700, color: esgotado ? "#a855f7" : C.text }}>{livre ? "—" : `${p.estoque_atual} ${p.unidade}`}{textoGarrafa(p) && <div style={{ color: C.muted, fontSize: 11, fontWeight: 400 }}>{textoGarrafa(p)}</div>}</td>
                  <td style={base.td}>{p.estoque_minimo}</td>
                  <td style={base.td}><span style={base.tag(statusCor)}>{statusLabel}</span></td>
                  <td style={base.td}>
                    <div style={base.row}>
                      <button style={base.btnSm(C.blue, "#fff")} onClick={() => abrirEdicao(p)}>✏️ Editar</button>
                      <button style={base.btnSm()} onClick={() => setEntradaModal(p)}>+ Entrada</button>
                      <button style={base.btnSm(C.red, "#fff")} onClick={() => desativar(p.id)}>Remover</button>
                    </div>
                  </td>
                </tr>
              );
            })}
            {lista.length === 0 && <tr><td colSpan={7} style={{ ...base.td, color: C.muted, textAlign: "center" }}>{produtos.length ? "Nenhum produto encontrado" : "Nenhum produto cadastrado"}</td></tr>}
          </tbody>
        </table>
        {listaToda.length > lista.length && (
          <div style={{ textAlign: "center", marginTop: 12 }}>
            <button style={base.btn(C.card2, C.text)} onClick={() => setLimite(l => l + 200)}>
              Mostrar mais ({listaToda.length - lista.length} restantes) · ou use a busca
            </button>
          </div>
        )}
      </div>
    </div>
  );
}