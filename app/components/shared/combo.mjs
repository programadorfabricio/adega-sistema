// ─── COMBO COM ESCOLHA DE ENERGÉTICO ──────────────────────
// Um código só por combo, mas na venda escolhe qual energético sai:
// Baly 2 L por sabor, Flying Horse 2 L ou Red Bull (latas, quantidade livre).
// A receita do combo baixa um energético genérico ("Baly 2 L"); a escolha
// substitui esse insumo pelo item escolhido, pra contar o estoque por sabor.
// Com Red Bull: tira R$ 10 do combo e soma R$ 13 por lata (padrão 4 = +R$ 42).
// A escolha fica gravada no nome do item vendido ("... — energético: 4x Red Bull"),
// então cancelamento e troca devolvem o energético certo sem coluna nova.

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
const ehRedBullLata = (p) => /red bull/.test(norm(p.nome)) && !/adicional|combo/.test(norm(p.nome));

// Opções de energético a partir dos produtos ativos cadastrados.
// Devolve [{ tipo: "2l"|"redbull", produto, rotulo }] — vazio se a loja não tem os itens.
export function opcoesEnergetico(produtos) {
  const ativos = (produtos || []).filter(p => p.ativo !== false && Number(p.preco) > 0);
  const opcoes = [];
  ativos.filter(ehBaly2L).sort((a, b) => a.nome.localeCompare(b.nome))
    .forEach(p => opcoes.push({ tipo: "2l", produto: p, rotulo: p.nome }));
  ativos.filter(ehFlying2L).sort((a, b) => a.nome.localeCompare(b.nome))
    .forEach(p => opcoes.push({ tipo: "2l", produto: p, rotulo: p.nome }));
  const latas = ativos.filter(ehRedBullLata)
    .sort((a, b) => Math.abs(Number(a.preco) - PRECO_LATA_RED_BULL) - Math.abs(Number(b.preco) - PRECO_LATA_RED_BULL));
  if (latas.length) opcoes.push({ tipo: "redbull", produto: latas[0], rotulo: latas[0].nome });
  return opcoes;
}

// Preço final do combo com a escolha. escolha: { tipo, quantidade } (quantidade = latas)
export function precoComboComEnergetico(precoCombo, escolha) {
  const base = Number(precoCombo) || 0;
  if (escolha?.tipo !== "redbull") return Math.round(base * 100) / 100;
  const latas = Math.max(1, Math.round(Number(escolha.quantidade) || LATAS_RED_BULL_PADRAO));
  return Math.round((base - DESCONTO_TROCA_RED_BULL + PRECO_LATA_RED_BULL * latas) * 100) / 100;
}

// Nome do item no carrinho/venda, com a escolha embutida
export function nomeItemCombo(combo, escolha) {
  const qtd = escolha.tipo === "redbull" ? Math.max(1, Math.round(Number(escolha.quantidade) || LATAS_RED_BULL_PADRAO)) : 1;
  return `${combo.nome} — energético: ${qtd > 1 ? `${qtd}x ` : ""}${escolha.produto.nome}`;
}

// Lê a escolha de volta do nome gravado: { quantidade, nome } ou null
export function lerEnergeticoDoNome(nomeProduto) {
  const m = String(nomeProduto || "").match(/— energético: (?:(\d+)x )?(.+)$/);
  if (!m) return null;
  return { quantidade: m[1] ? Number(m[1]) : 1, nome: m[2].trim() };
}
