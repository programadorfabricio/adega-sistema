"use client";
import { useState } from "react";
import { C, base, fmt } from "./constants";
import { LATAS_RED_BULL_PADRAO, precoComboComEnergetico } from "./combo.mjs";

// Ao vender um combo, pergunta qual energético sai (Baly 2 L por sabor,
// Flying Horse 2 L ou Red Bull em latas) pra baixar o estoque certo.
export default function EscolherEnergetico({ combo, opcoes, onEscolher, onCancelar }) {
  const [latas, setLatas] = useState(LATAS_RED_BULL_PADRAO);
  const preco = (o) => precoComboComEnergetico(combo.preco, { tipo: o.tipo, quantidade: latas });
  return (
    <div style={base.modal} onClick={onCancelar}>
      <div style={{ ...base.modalBox, maxWidth: 440 }} onClick={e => e.stopPropagation()}>
        <div style={{ fontWeight: 800, fontSize: 18, color: C.text, marginBottom: 4 }}>⚡ {combo.nome}</div>
        <div style={{ fontSize: 13, color: C.muted, marginBottom: 14 }}>Qual energético vai no combo?</div>
        <div style={{ display: "grid", gap: 8, maxHeight: 380, overflowY: "auto", marginBottom: 12 }}>
          {opcoes.map(o => (
            <div key={o.produto.id} style={{ display: "flex", alignItems: "center", gap: 8 }}>
              <button type="button" onClick={() => onEscolher({ tipo: o.tipo, produto: o.produto, quantidade: o.tipo === "redbull" ? latas : 1 })}
                style={{ flex: 1, padding: "14px 12px", borderRadius: 10, fontSize: 14, fontWeight: 700, cursor: "pointer", border: `1px solid ${C.border}`, background: C.card2, color: C.text, textAlign: "left", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                <span>{o.tipo === "redbull" ? `${latas}x ${o.rotulo}` : o.rotulo}</span>
                <span style={{ color: C.accent }}>{fmt(preco(o))}</span>
              </button>
              {o.tipo === "redbull" && (
                <div style={base.row}>
                  <button type="button" onClick={() => setLatas(Math.max(1, latas - 1))} style={{ ...base.btnSm(C.card2, C.muted), border: `1px solid ${C.border}` }}>−</button>
                  <span style={{ fontSize: 14, fontWeight: 700, minWidth: 20, textAlign: "center", color: C.text }}>{latas}</span>
                  <button type="button" onClick={() => setLatas(latas + 1)} style={{ ...base.btnSm(C.card2, C.muted), border: `1px solid ${C.border}` }}>+</button>
                </div>
              )}
            </div>
          ))}
        </div>
        <button style={base.btnOutline} onClick={onCancelar}>Cancelar</button>
      </div>
    </div>
  );
}
