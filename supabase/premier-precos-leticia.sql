-- ============================================================
-- ADEGA PREMIER — preços e acertos que a Letícia mandou em 18/11
-- Rode tudo de uma vez no SQL Editor (tradução do Chrome DESLIGADA).
-- Pode rodar de novo sem problema.
--
-- Já estavam certos depois da limpeza (não muda nada):
--   Bacardi 40 · José Cuervo 95 · Sombrero 80 · Tequiloka 65 ·
--   Chuva de Prata 65 · Amarula 115 · Jack James 12/35/55 ·
--   balas, doces, chicletes, pirulito, paçoca, queijo, amendoim e soltos
--   (cada valor já tem o seu código de barras).
-- ============================================================

create or replace function pg_temp.juntar(fica_nome text, sai_nome text) returns text
language plpgsql as $$
declare
  f premier.produtos%rowtype;
  s premier.produtos%rowtype;
begin
  select * into f from premier.produtos where ativo and lower(trim(nome)) = lower(trim(fica_nome)) limit 1;
  select * into s from premier.produtos where ativo and lower(trim(nome)) = lower(trim(sai_nome)) limit 1;
  if f.id is null or s.id is null or f.id = s.id then
    return 'pulado: ' || sai_nome || ' -> ' || fica_nome;
  end if;
  update premier.produtos set ativo = false, codigo_barras = null where id = s.id;
  update premier.produtos set
    estoque_atual = greatest(coalesce(f.estoque_atual, 0), coalesce(s.estoque_atual, 0)),
    codigo_barras = coalesce(nullif(trim(f.codigo_barras), ''), nullif(trim(s.codigo_barras), '')),
    preco = case when coalesce(f.preco, 0) = 0 then s.preco else f.preco end
  where id = f.id;
  update premier.produto_insumos set insumo_id = f.id where insumo_id = s.id;
  update premier.produto_insumos set produto_id = f.id
   where produto_id = s.id
     and not exists (select 1 from premier.produto_insumos x where x.produto_id = f.id);
  return 'ok: ' || s.nome || ' -> ' || f.nome;
end $$;

-- 1) Chandon Passion = Chandon Rosé (garrafa R$ 130, 750 ml)
select pg_temp.juntar('Espumante Chandon Rosé', 'CHANDON PASSION 750');
update premier.produtos set nome = 'Espumante Chandon Rosé (Passion) 750 ml', preco = 130
where ativo and lower(trim(nome)) in ('espumante chandon rosé', 'espumante chandon rosé (passion) 750 ml');

-- 2) Doces e soltos repetidos: fica só o "por valor" (com código de barras)
select pg_temp.juntar(v.fica, v.sai) from (values
  ('Doce R$ 3,50',            'DOCES (+3,50)'),
  ('Doce R$ 2,00',            'Doce de leite 2,00'),
  ('Doce R$ 2,50',            'Doce de banana (2,50)'),
  ('Cigarro solto R$ 1,50',   'CIGARRO DE SABOR')
) v(fica, sai);

-- 3) Black Stone: copo 12, garrafa 35, combo 55 (igual Jack James)
update premier.produtos set preco = 12 where ativo and nome = 'Copo Whisky Black Stone';
update premier.produtos set preco = 35 where ativo and nome = 'Whisky Black Stone';
update premier.produtos set preco = 55 where ativo and nome = 'Combo Whisky Black Stone';

-- 4) Flying Horse R$ 9 · copos de 700 ml: 1000 no estoque
update premier.produtos set preco = 9 where ativo and nome = 'FLYING HORSE 2 LT';
update premier.produtos set estoque_atual = 1000 where ativo and nome = 'Copo 700 ml avulso';

-- 5) Combo com Red Bull: tira R$ 10 do energético e põe 4 latas (4 x 13 = 52) → + R$ 42
insert into premier.produtos (nome, categoria, preco, estoque_atual, controla_estoque, ativo)
select 'Adicional combo: troca por 4 Red Bull', 'combo', 42, 0, false, true
where not exists (select 1 from premier.produtos where ativo and nome = 'Adicional combo: troca por 4 Red Bull');

-- 6) Tamanhos certos das garrafas
update premier.produtos set nome = replace(nome, 'Gin Döber 750 ml', 'Gin Döber 900 ml')
where ativo and nome like 'Gin Döber 750 ml%';
update premier.produtos p set nome = v.novo from (values
  ('Whisky Black Stone',          'Whisky Black Stone 1 L'),
  ('Whisky Black Street',         'Whisky Black Street 900 ml'),
  ('Whisky Jim Beam',             'Whisky Jim Beam 1 L'),
  ('Whisky Ballantine''s Sunshine','Whisky Ballantine''s Sunshine 750 ml'),
  ('Busca Brisa azul',            'Busca Brisa azul 1 L'),
  ('Busca Brisa AMARELA',         'Busca Brisa amarela 900 ml'),
  ('Busca Brisa VERDE',           'Busca Brisa verde 900 ml'),
  ('H2O LATA',                    'H2OH Limoneto lata zero açúcar')
) v(antigo, novo)
where p.ativo and p.nome = v.antigo;

update premier.produtos set volume_ml = v.ml from (values
  ('Gin Döber 900 ml%', 900), ('Gin Eternity 900 ml%', 900), ('Gin Intencion 900 ml%', 900),
  ('Gin Beefeater Pink Strawberry 700 ml', 700), ('Gin Beefeater London Dry 750 ml', 750),
  ('Gin Beefeater Blackberry 700 ml', 700), ('Gin Gordon''s London Dry 750 ml', 750),
  ('Gin Gordon''s Premium Pink 700 ml', 700), ('Vodka Ciroc Red Berry 750 ml', 750),
  ('Whisky Johnnie Walker Blonde 750 ml', 750), ('Busca Brisa azul 1 L', 1000),
  ('Busca Brisa amarela 900 ml', 900), ('Busca Brisa verde 900 ml', 900),
  ('Gin Rock''s%1 L', 1000), ('Whisky Jack Daniel''s%1 L', 1000), ('Whisky Black Stone 1 L', 1000),
  ('Whisky Black Street 900 ml', 900), ('Whisky Jim Beam 1 L', 1000), ('Whisky Jack James 900 ml', 900),
  ('Rum Bacardí Big Apple 700 ml', 700), ('Tequila Tequi Loka 1 L', 1000)
) v(padrao, ml)
where ativo and nome like v.padrao;

-- Confere
select nome, preco, estoque_atual, coalesce(codigo_barras, '-') as codigo
from premier.produtos
where ativo and (nome ilike '%chandon%' or nome ilike '%black stone%' or nome ilike '%döber 900%'
   or nome ilike 'flying%' or nome = 'Copo 700 ml avulso' or nome ilike '%4 red bull%'
   or nome ilike 'doce r$%' or nome ilike 'cigarro solto%')
order by nome;
