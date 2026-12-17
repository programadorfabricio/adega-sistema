-- ============================================================
-- ADEGA PREMIER — limpeza de produtos repetidos (dez/2026)
-- Rode tudo de uma vez no SQL Editor (tradução do Chrome DESLIGADA).
-- Pode rodar de novo: o que já foi juntado é pulado.
--
-- "juntar(fica, sai)": o produto "sai" é desativado (o histórico de vendas
-- continua), o código de barras dele passa pro que fica (se o que fica não
-- tem), o estoque fica o MAIOR dos dois (são o mesmo produto contado duas
-- vezes), o preço fica o do que fica (se for 0, pega o do outro) e as
-- receitas de combo/copo/dose passam a usar o que fica.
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

select pg_temp.juntar(v.fica, v.sai) as resultado
from (values
  -- Bebidas
  (1,  'ANTARCTICA 1L',                                'Antarctica litrão 1 L'),
  (2,  'FLYING HORSE 2 LT',                            'Flying Horse 2 L'),
  (3,  'AMARULA 750 ML',                               'Licor Amarula 750 ml'),
  (4,  'Rum Bacardí Big Apple 700 ml',                 'BACARDI BIG APLLE'),
  (5,  'Whisky Black Stone',                           'BLACK STONE'),
  (6,  'Whisky Jack James 900 ml',                     'JACK JAMES 900 TRADICIONAL'),
  (7,  'Tequila José Cuervo Especial',                 'JOSE CUREVO ESPECIAL 750'),
  (8,  'Tequila Sombrero Negro 750 ml',                'SOMBRERO NEGRO GOLD 750 ML'),
  (9,  'Tequila Tequi Loka 1 L',                       'Tequiloka Authentic Silver 1L'),
  (10, 'Whisky Jack Daniel''s Blackberry 1 L',         'Whisky Jack Daniel''s blackberry'),
  (11, 'Espumante Chuva de Prata',                     'CHUVA DE PRATA 660 ML'),
  (12, 'COROTE COMBO WHISKY 1 LT',                     'COROTE COMBO WHISKY'),
  -- Cigarros e soltos
  (20, 'Black (Original)',                             'CIGARRO BLACK ORIGINAL'),
  (21, 'Cigarro Black solto R$ 2,00',                  'BLACK SOLTO'),
  (22, 'Gudang solto R$ 2,00',                         'CIGARRO GUDAN SOLTO'),
  (23, 'Cigarro solto R$ 0,50',                        'EIGHT SOLTO'),
  (24, 'Rothmans Global azul',                         'CIGARRO ROTHMANS GLOBAL AZUL'),
  (25, 'Tabaco solto R$ 1,50',                         'TABACO SOLTO'),
  (26, 'Palheiro solto R$ 1,00',                       'PALHEIROS SOLTOS (1,00)'),
  (27, 'Seda solta R$ 0,50',                           'Seda solta'),
  -- Fumo e palheiros
  (30, 'Fumo Acrema Blend',                            'ACREMA 20G'),
  (31, 'AMSTERDAM 25G',                                'Fumo Amsterdam 25 g'),
  (32, 'Fumo Canoeiro 25 g',                           'CANOEIRO FUMO DESFIADO'),
  (33, 'Fumo Juriti 30 g',                             'JURITI FUMO'),
  (34, 'Fumo Don Tobacco Breeze 25 g',                 'TABACO DON'),
  (35, 'PAPEL PARA CIGARRO TREVO',                     'Papel Trevo'),
  (36, 'Palheiro Pantaneiro café',                     'PANTANEIRO CAFE'),
  (37, 'Palheiro Pantaneiro menta',                    'PANTANEIRO MENTA'),
  (38, 'Palheiro Paulistinha marrom (Tradicional)',    'PAULISTINHA TRADICIONAL'),
  (39, 'Palheiro Paulistinha branco (Classic)',        'PAULISTINHA CLASSIC COM FILTRO'),
  (40, 'Palheiro Paulistinha serie ouro',              'PAULISTINHA OURO'),
  (41, 'Palheiro Terra Tombada dourado (Série Ouro)',  'TERRA TOMBADA SERI OURO'),
  (42, 'Palheiro Terra Tombada rosa (Tutti-Frutti)',   'TERRA TOMBADA TUTTI FRUTTI'),
  (43, 'Palheiro Terra Tombada roxo (Uva)',            'TERRA TOMBADA UVA'),
  (44, 'Palheiro Terra Tombada preto (Tradicional)',   'PAIEIRO TERRA TOMBADA TRADICIONAL'),
  (45, 'Palheiro Paraty tradicional',                  'PALHEIROS PARATY'),
  -- Essências
  (50, 'Essência Haze Double Bubblegum 50 g',          'ESSENCIA HAZE DOUBLE BUBBLEGUM'),
  (51, 'Essência Haze Icy Tango 50 g',                 'ESSENCIA HAZE ICE TANGO'),
  (52, 'Essência Haze Iced Cucumberita 50 g',          'ESSENCIA HAZE ICED CUCUMERITA'),
  (53, 'Essência Haze Mint Supreme 50 g',              'ESSENCIA HAZE MENT SUPREME'),
  (54, 'Essência Haze orange gream',                   'ESSENCIA HAZE ORANGE GREM'),
  (55, 'Essência Haze PCK 50 g',                       'ESSENCIA HAZE PCK'),
  (56, 'Essência Haze Purple Krush 50 g',              'ESSENCIA HAZE PURPLE KRUSH'),
  (57, 'Essência Haze Ultimint 50 g',                  'ESSENCIA HAZE ULTIMINT'),
  (58, 'Essência Primal Session Fresh Menta 50 g',     'ESSENCIA PRIMAL MENTA'),
  (59, 'Essência Z8Y Hapocalyx Mint 50 g',             'ESSENCIA ZGY HAPOCALYX MINT'),
  -- Sedas e acessórios
  (60, 'SEDA BEM BOLADO BROWN',                        'Seda Bem Bolado'),
  (61, 'SEDA SMOKING BROWN',                           'Seda Smoking (marron)'),
  (62, 'SEDA DOLAR',                                   'Seda $100 Bill'),
  (63, 'PITEIRA HONEYPUFF PEQUENA',                    'Piteira HoneyPuff'),
  (64, 'PITEIRA TONABÊ',                               'Piteira Tonabê (36)'),
  (65, 'Cinzeiro R$ 40,00',                            'Cinzeiro de vidro'),
  (66, 'Cinzeiro R$ 40,00',                            'CINZEIRO VIDRO'),
  -- Doces
  (70, 'Trakinas babbaloo',                            'TRAKINAS TUTTI FRUTTI'),
  (71, 'Pirulito R$ 0,50',                             'Pirulito'),
  (72, 'Bala R$ 0,30',                                 'Bala avulsa (outros sabores)'),
  (73, 'Bala R$ 0,30',                                 'Bala de café (avulsa)')
) v(ordem, fica, sai)
order by v.ordem;

-- Lixo da implantação (preço 0 / pedido pra tirar)
update premier.produtos set ativo = false
where ativo and nome in ('Amstel long neck 355 ml', 'Eisenbahn long neck 355 ml', 'COPÃO DE 10');

-- Soltos com estoque inventado (996, 991...): vendem sem controlar estoque, como as balas
update premier.produtos set controla_estoque = false, estoque_atual = 0
where ativo and nome in ('Cigarro solto R$ 0,50', 'Cigarro solto R$ 1,50', 'Palheiro solto R$ 1,00',
                         'PALHEIROS SOLTO (4,00)', 'Tabaco solto R$ 1,50', 'Cigarro Black solto R$ 2,00',
                         'Gudang solto R$ 2,00', 'Seda solta R$ 0,50');

-- Categoria certa pro que foi parar em "acessórios"
update premier.produtos p set categoria = v.cat
from (values
  ('AGUA 1/5 SEM GAS', 'água'), ('AGUA LINDOIA COM GAS 510 ML', 'água'),
  ('BALY MANGO LOKO 473 ML', 'energético'), ('BALY MELANCIA 2 LT', 'energético'),
  ('BALY MORANGO E PESEGO 2 LT', 'energético'), ('BALY TROPICAL 2 LT', 'energético'),
  ('FLYING HORSE 2 LT', 'energético'),
  ('CARVALHO 965 ML', 'cachaça'), ('VELHO BARREIRO 910 ML', 'cachaça'),
  ('COROTE COMBO WHISKY 1 LT', 'bebida quente'),
  ('MICHELOB ULTRA SEM GLUTEN 330 ML', 'cerveja'), ('PETRA CERVEJA 350 ML', 'cerveja'),
  ('Whisky Passport 1 L HONEY', 'whisky'),
  ('CHICLETE BRINQ', 'doces'), ('Doce de banana (2,50)', 'doces'),
  ('PITEIRA HONEYPUFF PEQUENA', 'tabacaria')
) v(nome, cat)
where p.ativo and lower(trim(p.nome)) = lower(v.nome) and p.categoria = 'acessórios';

-- Confere: quanto sobrou ativo e o que ainda tem preço 0
select 'ativos' as o_que, count(*)::text as valor from premier.produtos where ativo
union all
select 'preço zero: ' || nome, estoque_atual::text from premier.produtos where ativo and preco = 0
order by 1;
