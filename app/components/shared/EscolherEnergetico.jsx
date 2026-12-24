"use client";
import { useState } from "react";
import { C, base, fmt } from "./constants";
import { LATAS_RED_BULL_PADRAO, precoComboComEnergetico, rotuloSaborRedBull } from "./combo.mjs";

// Ao vender um combo, pergunta qual energético sai (Baly 2 L por sabor,
// Flying Horse 2 L ou Red Bull em latas por sabor, podendo misturar)
// pra baixar o estoque certo.
export default function EscolherEnergetico({ combo, opcoes, onEscolher, onCancelar }) {
  const opcaoRedBull = opcoes.find(o => o.tipo === "redbull");
  const sabores = opcaoRedBull?.produtos || [];
  // Começa com o padrão (4 latas) no primeiro sabor (tradicional)
  const [qtdPorSabor, setQtdPorSabor] = useState(() =>
    Object.fromEntries(sabores.map((p, i) => [p.id, i === 0 ? LATAS_RED_BULL_PADRAO : 0])));
  const latas = sabores
    .map(p => ({ produto: p, quantidade: qtdPorSabor[p.id] || 0 }))
    .filter(l => l.quantidade > 0);
  const totalLatas = latas.reduce((a, l) => a + l.quantidade, 0);
  const precoRedBull = precoComboComEnergetico(combo.preco, { tipo: "redbull", latas });
  const mudarQtd = (id, delta) =>
    setQtdPorSabor(q => ({ ...q, [id]: Math.max(0, (q[id] || 0) + delta) }));

  const btnOpcao = {
    flex: 1, padding: "14px 12px", borderRadius: 10, fontSize: 14, fontWeight: 700,
    cursor: "pointer", border: `1px solid ${C.border}`, background: C.card2, color: C.text,
    textAlign: "left", display: "flex", justifyContent: "space-between", alignItems: "center",
  };
  const btnQtd = { ...base.btnSm(C.card2, C.muted), border: `1px solid ${C.border}` };

  return (
    <div style={base.modal} onClick={onCancelar}>
      <div style={{ ...base.modalBox, maxWidth: 440 }} onClick={e => e.stopPropagation()}>
        <div style={{ fontWeight: 800, fontSize: 18, color: C.text, marginBottom: 4 }}>⚡ {combo.nome}</div>
        <div style={{ fontSize: 13, color: C.muted, marginBottom: 14 }}>Qual energético vai no combo?</div>
        <div style={{ display: "grid", gap: 8, maxHeight: 440, overflowY: "auto", marginBottom: 12 }}>
          <button type="button" onClick={() => onEscolher("normal")} style={btnOpcao}>
            <span>Combo normal (sem trocar)</span>
            <span style={{ color: C.accent }}>{fmt(precoComboComEnergetico(combo.preco, null))}</span>
          </button>
          {opcoes.filter(o => o.tipo === "2l").map(o => (
            <button key={o.produto.id} type="button"
              onClick={() => onEscolher({ tipo: "2l", produto: o.produto, quantidade: 1 })}
              style={btnOpcao}>
              <span>{o.rotulo}</span>
              <span style={{ color: C.accent }}>{fmt(precoComboComEnergetico(combo.preco, { tipo: "2l" }))}</span>
            </button>
          ))}
          {opcaoRedBull && (
            <div style={{ border: `1px solid ${C.border}`, borderRadius: 10, background: C.card2, padding: "12px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4 }}>
                <span style={{ fontSize: 14, fontWeight: 700, color: C.text }}>Red Bull (latas)</span>
                <span style={{ fontSize: 14, fontWeight: 700, color: C.accent }}>{fmt(precoRedBull)}</span>
              </div>
              <div style={{ fontSize: 12, color: C.muted, marginBottom: 10 }}>
                Monte as latas por sabor — pode misturar. {totalLatas} lata{totalLatas === 1 ? "" : "s"} no total.
              </div>
              <div style={{ display: "grid", gap: 6, marginBottom: 12 }}>
                {sabores.map(p => (
                  <div key={p.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ flex: 1, fontSize: 14, color: C.text }}>{rotuloSaborRedBull(p.nome)}</span>
                    <div style={base.row}>
                      <button type="button" onClick={() => mudarQtd(p.id, -1)} style={btnQtd}>−</button>
                      <span style={{ fontSize: 14, fontWeight: 700, minWidth: 20, textAlign: "center", color: C.text }}>{qtdPorSabor[p.id] || 0}</span>
                      <button type="button" onClick={() => mudarQtd(p.id, 1)} style={btnQtd}>+</button>
                    </div>
                  </div>
                ))}
              </div>
              <button type="button" disabled={totalLatas === 0}
                onClick={() => onEscolher({ tipo: "redbull", latas })}
                style={{ ...btnOpcao, width: "100%", justifyContent: "center", opacity: totalLatas === 0 ? 0.5 : 1, cursor: totalLatas === 0 ? "default" : "pointer" }}>
                Adicionar com {totalLatas}x Red Bull · {fmt(precoRedBull)}
              </button>
            </div>
          )}
        </div>
        <button style={base.btnOutline} onClick={onCancelar}>Cancelar</button>
      </div>
    </div>
  );
}
