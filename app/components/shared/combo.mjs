// ─── COMBO COM ESCOLHA DE ENERGÉTICO ──────────────────────
// Um código só por combo, mas na venda escolhe qual energético sai:
// Baly 2 L por sabor, Flying Horse 2 L ou Red Bull em latas por sabor
// (pode misturar, ex.: 2 tradicional + 2 morango).
// A receita do combo baixa um energético genérico ("Baly 2 L"); a escolha
// substitui esse insumo pelo item escolhido, pra contar o estoque por sabor.
// Com Red Bull: tira R$ 10 do combo e soma R$ 13 por lata (padrão 4 = +R$ 42).
// A escolha fica gravada no nome do item vendido
// ("... — energético: 2x RED BULL LATA TRADICIONAL 250 ML + 2x RED BULL LATA MORANGO E PESSEGO"),
// então cancelamento e troca devolvem os sabores certos sem coluna nova.

export const PRECO_LATA_RED_BULL = 13;
export const DESCONTO_TROCA_RED_BULL = 10;
export const LATAS_RED_BULL_PADRAO = 4;

const norm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");

export const ehCombo = (p) => /^combo\s/i.test(String(p?.nome || "").trim());

// Insumo genérico da receita que a escolha substitui
export const ehEnergeticoGenerico = (nome) => {
  const n = norm(nome);
  return n === "baly 2 l" || /^flying horse 2/.test(n);
};

const ehBaly2L = (p) => /baly/.test(norm(p.nome)) && /2\s*(l|lt)\b/.test(norm(p.nome)) && !ehEnergeticoGenerico(p.nome);
const ehFlying2L = (p) => /^flying horse 2/.test(norm(p.nome));
// \b pra não excluir o sabor TRADICIONAL (contém "adicional")
const ehRedBullLata = (p) => /red bull/.test(norm(p.nome)) && !/\badicional\b|\bcombo\b/.test(norm(p.nome));

// "RED BULL LATA MORANGO E PESSEGO" -> "Morango e pessego" (rótulo curto na tela)
export function rotuloSaborRedBull(nome) {
  const resto = String(nome || "").replace(/^\s*red bull\s*(lata\s*)?/i, "").trim();
  if (!resto) return "Red Bull";
  return resto.charAt(0).toUpperCase() + resto.slice(1).toLowerCase();
}

// Opções de energético a partir dos produtos ativos cadastrados.
// Devolve [{ tipo: "2l", produto, rotulo }] e, se houver latas,
// uma opção { tipo: "redbull", produtos: [sabores], rotulo } —
// vazio se a loja não tem os itens.
export function opcoesEnergetico(produtos) {
  const ativos = (produtos || []).filter(p => p.ativo !== false && Number(p.preco) > 0);
  const opcoes = [];
  ativos.filter(ehBaly2L).sort((a, b) => a.nome.localeCompare(b.nome))
    .forEach(p => opcoes.push({ tipo: "2l", produto: p, rotulo: p.nome }));
  ativos.filter(ehFlying2L).sort((a, b) => a.nome.localeCompare(b.nome))
    .forEach(p => opcoes.push({ tipo: "2l", produto: p, rotulo: p.nome }));
  const latas = ativos.filter(ehRedBullLata).sort((a, b) => {
    const trad = (p) => /tradicional/.test(norm(p.nome)) ? 0 : 1;
    return trad(a) - trad(b) || a.nome.localeCompare(b.nome);
  });
  if (latas.length) opcoes.push({ tipo: "redbull", produtos: latas, rotulo: "Red Bull (latas)" });
  return opcoes;
}

// Latas da escolha, normalizadas: [{ produto, quantidade }] só com qtd > 0.
// Aceita o formato novo { latas: [...] } e o antigo { produto, quantidade }.
export function latasDaEscolha(escolha) {
  if (escolha?.tipo !== "redbull") return [];
  const brutas = Array.isArray(escolha.latas) && escolha.latas.length
    ? escolha.latas
    : [{ produto: escolha.produto, quantidade: escolha.quantidade ?? LATAS_RED_BULL_PADRAO }];
  return brutas
    .map(l => ({ produto: l.produto, quantidade: Math.max(0, Math.round(Number(l.quantidade) || 0)) }))
    .filter(l => l.produto && l.quantidade > 0);
}

export const totalLatas = (escolha) => latasDaEscolha(escolha).reduce((a, l) => a + l.quantidade, 0);

// Preço final do combo com a escolha
export function precoComboComEnergetico(precoCombo, escolha) {
  const base = Number(precoCombo) || 0;
  if (escolha?.tipo !== "redbull") return Math.round(base * 100) / 100;
  const latas = Math.max(1, totalLatas(escolha) || LATAS_RED_BULL_PADRAO);
  return Math.round((base - DESCONTO_TROCA_RED_BULL + PRECO_LATA_RED_BULL * latas) * 100) / 100;
}

// Nome do item no carrinho/venda, com a escolha embutida
export function nomeItemCombo(combo, escolha) {
  if (escolha.tipo === "redbull") {
    const partes = latasDaEscolha(escolha).map(l => `${l.quantidade}x ${l.produto.nome}`);
    return `${combo.nome} — energético: ${partes.join(" + ")}`;
  }
  return `${combo.nome} — energético: ${escolha.produto.nome}`;
}

// Lê a escolha de volta do nome gravado: [{ quantidade, nome }] ou null.
// Entende o formato misturado ("2x A + 2x B") e o antigo ("4x A", "Baly...").
export function lerEnergeticoDoNome(nomeProduto) {
  const m = String(nomeProduto || "").match(/— energético: (.+)$/);
  if (!m) return null;
  const partes = m[1].split(" + ").map(s => s.trim()).filter(Boolean);
  if (!partes.length) return null;
  return partes.map(parte => {
    const mm = parte.match(/^(\d+)x (.+)$/);
    return mm ? { quantidade: Number(mm[1]), nome: mm[2].trim() } : { quantidade: 1, nome: parte };
  });
}
