// node --test scripts/combo.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import {
  opcoesEnergetico, precoComboComEnergetico, nomeItemCombo,
  lerEnergeticoDoNome, rotuloSaborRedBull, totalLatas,
} from "../app/components/shared/combo.mjs";

const produtos = [
  { id: "baly-gen", nome: "Baly 2 L", preco: 15, ativo: true },
  { id: "baly-mel", nome: "BALY MELANCIA 2 LT", preco: 15, ativo: true },
  { id: "baly-mor", nome: "BALY MORANGO E PESEGO 2 LT", preco: 15, ativo: true },
  { id: "fly", nome: "FLYING HORSE 2 LT", preco: 9, ativo: true },
  { id: "rb-trad", nome: "RED BULL LATA TRADICIONAL 250 ML", preco: 13, ativo: true },
  { id: "rb-amora", nome: "RED BULL LATA AMORA", preco: 13, ativo: true },
  { id: "rb-mor", nome: "RED BULL LATA MORANGO E PESSEGO", preco: 13, ativo: true },
  { id: "rb-zero", nome: "RED BULL LATA ZERO", preco: 13, ativo: true },
  { id: "adic", nome: "Adicional combo: troca por 4 Red Bull", preco: 42, ativo: true },
];
const combo = { id: "c1", nome: "Combo Gin Intencion morango", preco: 50 };

test("opções: Baly por sabor, Flying e uma opção Red Bull com todos os sabores", () => {
  const opcoes = opcoesEnergetico(produtos);
  assert.deepEqual(opcoes.filter(o => o.tipo === "2l").map(o => o.produto.id),
    ["baly-mel", "baly-mor", "fly"]);
  const rb = opcoes.find(o => o.tipo === "redbull");
  assert.deepEqual(rb.produtos.map(p => p.id), ["rb-trad", "rb-amora", "rb-mor", "rb-zero"]);
});

test("preço Red Bull misturado: combo - 10 + 13 por lata total", () => {
  const escolha = { tipo: "redbull", latas: [
    { produto: produtos[4], quantidade: 2 },
    { produto: produtos[6], quantidade: 2 },
  ] };
  assert.equal(totalLatas(escolha), 4);
  assert.equal(precoComboComEnergetico(50, escolha), 92);
  assert.equal(precoComboComEnergetico(50, { tipo: "redbull", latas: [{ produto: produtos[4], quantidade: 6 }] }), 118);
  assert.equal(precoComboComEnergetico(50, { tipo: "2l", produto: produtos[1] }), 50);
});

test("nome do item grava os sabores e a leitura devolve cada um", () => {
  const escolha = { tipo: "redbull", latas: [
    { produto: produtos[4], quantidade: 2 },
    { produto: produtos[6], quantidade: 2 },
    { produto: produtos[5], quantidade: 0 },
  ] };
  const nome = nomeItemCombo(combo, escolha);
  assert.equal(nome, "Combo Gin Intencion morango — energético: 2x RED BULL LATA TRADICIONAL 250 ML + 2x RED BULL LATA MORANGO E PESSEGO");
  assert.deepEqual(lerEnergeticoDoNome(nome), [
    { quantidade: 2, nome: "RED BULL LATA TRADICIONAL 250 ML" },
    { quantidade: 2, nome: "RED BULL LATA MORANGO E PESSEGO" },
  ]);
});

test("leitura entende o formato antigo (venda já feita)", () => {
  assert.deepEqual(
    lerEnergeticoDoNome("Combo Gin Intencion morango — energético: 4x RED BULL LATA TRADICIONAL 250 ML"),
    [{ quantidade: 4, nome: "RED BULL LATA TRADICIONAL 250 ML" }]);
  assert.deepEqual(
    lerEnergeticoDoNome("Combo Gin Intencion morango — energético: BALY MELANCIA 2 LT"),
    [{ quantidade: 1, nome: "BALY MELANCIA 2 LT" }]);
  assert.equal(lerEnergeticoDoNome("Cerveja lata"), null);
});

test("rótulo curto do sabor", () => {
  assert.equal(rotuloSaborRedBull("RED BULL LATA TRADICIONAL 250 ML"), "Tradicional 250 ml");
  assert.equal(rotuloSaborRedBull("RED BULL LATA MORANGO E PESSEGO"), "Morango e pessego");
});
