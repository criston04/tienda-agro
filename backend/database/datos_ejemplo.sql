-- =============================================================================
-- Sistema web para una tienda agropecuaria ("Tu Tienda Agropecuaria de Confianza")
-- DATOS DE EJEMPLO CANÓNICOS - versión 1.2 (2026-11-09)
--   Bloque A (Sprint 2): categorías, productos y fichas técnicas.
--   Bloque B (Sprint 3): lotes de animales, existencias y su ENTRADA en el kárdex.
--
-- Se ejecuta UNA vez, sobre la base recién creada con esquema_completo.sql. Usa
-- identificadores fijos para que las referencias sean legibles. Las fechas son relativas a
-- CURRENT_DATE: los datos sirven cualquier día en que se carguen. La primera sentencia fija
-- time_zone = '-05:00' en la sesión de carga, para que «hoy» sea el de Tingo María aunque el
-- servidor esté en UTC (entre las 19:00 y las 24:00 de Lima la fecha UTC ya es la del día siguiente).
--
-- No crea usuarios ni clientes: el primer administrador se crea con "npm run crear-usuario"
-- (Sprint 1) y los clientes con el autorregistro o en mostrador. Por eso los lotes y las
-- ENTRADA de esta carga llevan id_usuario NULL ("carga por guion"). La aplicación siempre
-- informa el usuario; el esquema admite NULL en lote_animal.id_usuario_registro (sin otra
-- restricción) y en las ENTRADA (chk_movimiento_usuario lo exige en SALIDA, DEVOLUCION y AJUSTE).
--
-- Fotos (HU003): imagen_url es una ruta relativa del frontend. Los archivos van en
-- frontend/public/img/productos/ (propuesta del Sprint 2: fotos propias o de licencia libre);
-- si una foto falta, la tarjeta muestra la imagen genérica.
--
-- Nombres y precios (en soles) verosímiles para una tienda de Tingo María (selva alta).
-- Son DATOS DE EJEMPLO: las dosis son referenciales y no reemplazan la indicación del médico
-- veterinario ni la etiqueta del fabricante.
-- =============================================================================

SET time_zone = '-05:00';

-- -----------------------------------------------------------------------------
-- BLOQUE A (Sprint 2) - Categorías (RF04, RNF05). tipo_control decide las reglas.
-- -----------------------------------------------------------------------------
INSERT INTO categoria (id_categoria, nombre, descripcion, tipo_control, orden) VALUES
  (1, 'Animales vivos',          'Pollitos BB y conejos de recría, por lotes con fecha de entrega y cupo.', 'LOTE_ANIMAL',           1),
  (2, 'Alimentos balanceados',   'Alimento formulado por etapa: inicio, crecimiento y engorde.',            'STOCK',                 2),
  (3, 'Granos',                  'Maíz amarillo duro entero o molido, por sacos.',                          'STOCK',                 3),
  (4, 'Medicinas veterinarias',  'Antibióticos y biológicos de uso veterinario.',                           'STOCK_CON_VENCIMIENTO', 4),
  (5, 'Suplementos y vitaminas', 'Vitaminas, minerales y electrolitos para aves y conejos.',                'STOCK_CON_VENCIMIENTO', 5);

-- -----------------------------------------------------------------------------
-- Productos (RF04, HU003). cantidad_minima_pedido = 25 en pollitos BB (RN07).
-- -----------------------------------------------------------------------------
INSERT INTO producto (id_producto, id_categoria, nombre, descripcion, imagen_url, precio_unitario, unidad_medida, cantidad_minima_pedido, stock_minimo) VALUES
  (1, 1, 'Pollito BB Cobb 500',
      'Pollito de un día de la línea de carne Cobb 500, entregado en caja térmica el día de la eclosión. Se reserva por lote.',
      '/img/productos/pollito-bb-cobb-500.jpg', 3.20, 'unidad', 25, 0),
  (2, 1, 'Conejo de recría Nueva Zelanda',
      'Gazapo destetado de raza Nueva Zelanda blanco, de 35 a 45 días de edad. Se reserva por camada.',
      '/img/productos/conejo-nueva-zelanda.jpg', 28.00, 'unidad', 1, 0),
  (3, 2, 'Alimento balanceado de inicio para pollos',
      'Alimento en migaja para pollos de carne de 1 a 21 días.',
      '/img/productos/balanceado-inicio-pollos.jpg', 118.00, 'saco de 40 kg', 1, 20),
  (4, 2, 'Alimento balanceado de engorde para pollos',
      'Alimento peletizado para pollos de carne desde el día 22 hasta la saca.',
      '/img/productos/balanceado-engorde-pollos.jpg', 132.00, 'saco de 50 kg', 1, 20),
  (5, 2, 'Alimento balanceado para conejos de recría',
      'Alimento peletizado con fibra para conejos en recría y engorde.',
      '/img/productos/balanceado-conejos.jpg', 105.00, 'saco de 40 kg', 1, 30),
  (6, 3, 'Maíz amarillo duro entero',
      'Maíz amarillo duro seco y limpio, grano entero.',
      '/img/productos/maiz-amarillo-entero.jpg', 78.00, 'saco de 50 kg', 1, 30),
  (7, 3, 'Maíz amarillo duro molido',
      'Maíz amarillo duro molido, listo para mezclar en la ración.',
      '/img/productos/maiz-amarillo-molido.jpg', 84.00, 'saco de 50 kg', 1, 15),
  (8, 4, 'Enrofloxacina 10 % solución oral',
      'Antibiótico de amplio espectro para administrar en el agua de bebida.',
      '/img/productos/enrofloxacina-10.jpg', 24.00, 'frasco de 100 ml', 1, 10),
  (9, 4, 'Oxitetraciclina 20 % polvo soluble',
      'Antibiótico en polvo soluble para el agua de bebida.',
      '/img/productos/oxitetraciclina-20.jpg', 9.50, 'sobre de 100 g', 1, 20),
  (10, 4, 'Vacuna Newcastle cepa La Sota',
      'Vacuna viva liofilizada contra la enfermedad de Newcastle. Requiere cadena de frío.',
      '/img/productos/vacuna-newcastle.jpg', 32.00, 'frasco de 1000 dosis', 1, 5),
  (11, 5, 'Complejo B con electrolitos polvo soluble',
      'Vitaminas del complejo B y electrolitos para la recepción de pollitos y periodos de estrés por calor.',
      '/img/productos/complejo-b-electrolitos.jpg', 8.00, 'sobre de 100 g', 1, 20),
  (12, 5, 'Vitaminas AD3E solución oral',
      'Vitaminas A, D3 y E para el agua de bebida en etapas de crecimiento.',
      '/img/productos/vitaminas-ad3e.jpg', 18.50, 'frasco de 100 ml', 1, 10);

-- -----------------------------------------------------------------------------
-- Fichas técnicas (RF05; HU004: aporte proteico, especie de destino y presentación;
-- dosis en medicinas; raza en animales)
-- -----------------------------------------------------------------------------
INSERT INTO ficha_tecnica (id_producto, atributo, valor, orden) VALUES
  (1, 'Especie de destino', 'Pollos de carne', 1),
  (1, 'Raza o línea', 'Cobb 500', 2),
  (1, 'Edad a la entrega', '1 día', 3),
  (1, 'Presentación', 'Caja térmica de 100 pollitos; mínimo 25 por reserva', 4),
  (2, 'Especie de destino', 'Conejos', 1),
  (2, 'Raza o línea', 'Nueva Zelanda blanco', 2),
  (2, 'Edad a la entrega', '35 a 45 días (destetado)', 3),
  (2, 'Presentación', 'Unidad, en jaba de transporte', 4),
  (3, 'Especie de destino', 'Pollos de carne', 1),
  (3, 'Etapa', 'Inicio (1 a 21 días)', 2),
  (3, 'Aporte proteico', '21 % de proteína cruda', 3),
  (3, 'Presentación', 'Saco de 40 kg, en migaja', 4),
  (4, 'Especie de destino', 'Pollos de carne', 1),
  (4, 'Etapa', 'Engorde (22 días a la saca)', 2),
  (4, 'Aporte proteico', '18 % de proteína cruda', 3),
  (4, 'Presentación', 'Saco de 50 kg, peletizado', 4),
  (5, 'Especie de destino', 'Conejos', 1),
  (5, 'Etapa', 'Recría y engorde', 2),
  (5, 'Aporte proteico', '16 % de proteína cruda', 3),
  (5, 'Fibra', '14 % de fibra cruda', 4),
  (5, 'Presentación', 'Saco de 40 kg, peletizado', 5),
  (6, 'Especie de destino', 'Aves y conejos', 1),
  (6, 'Aporte proteico', '8 % de proteína cruda (aporte principal: energía)', 2),
  (6, 'Presentación', 'Saco de 50 kg, grano entero', 3),
  (7, 'Especie de destino', 'Aves y conejos', 1),
  (7, 'Aporte proteico', '8 % de proteína cruda (aporte principal: energía)', 2),
  (7, 'Presentación', 'Saco de 50 kg, molido', 3),
  (8, 'Especie de destino', 'Aves', 1),
  (8, 'Principio activo', 'Enrofloxacina 100 mg/ml', 2),
  (8, 'Dosis referencial', '1 ml por cada 2 litros de agua de bebida, de 3 a 5 días', 3),
  (8, 'Periodo de retiro', '7 días antes del beneficio', 4),
  (8, 'Presentación', 'Frasco de 100 ml', 5),
  (9, 'Especie de destino', 'Aves y conejos', 1),
  (9, 'Principio activo', 'Oxitetraciclina clorhidrato 200 mg/g', 2),
  (9, 'Dosis referencial', '1 g por cada 2 litros de agua de bebida, de 5 a 7 días', 3),
  (9, 'Periodo de retiro', '7 días antes del beneficio', 4),
  (9, 'Presentación', 'Sobre de 100 g', 5),
  (10, 'Especie de destino', 'Aves', 1),
  (10, 'Tipo', 'Vacuna viva liofilizada, cepa La Sota', 2),
  (10, 'Dosis referencial', '1 dosis por ave, vía ocular o en el agua de bebida', 3),
  (10, 'Conservación', 'Refrigerada entre 2 y 8 °C', 4),
  (10, 'Presentación', 'Frasco de 1000 dosis', 5),
  (11, 'Especie de destino', 'Aves y conejos', 1),
  (11, 'Composición', 'Vitaminas B1, B2, B6 y B12, sodio y potasio', 2),
  (11, 'Dosis referencial', '1 g por litro de agua de bebida, de 3 a 5 días', 3),
  (11, 'Presentación', 'Sobre de 100 g', 4),
  (12, 'Especie de destino', 'Aves y conejos', 1),
  (12, 'Composición', 'Vitamina A, vitamina D3 y vitamina E', 2),
  (12, 'Dosis referencial', '1 ml por cada 4 litros de agua de bebida, de 3 a 5 días', 3),
  (12, 'Presentación', 'Frasco de 100 ml', 4);


-- -----------------------------------------------------------------------------
-- BLOQUE B (Sprint 3) - Lotes de animales (RF06, RF11). Cinco vigentes, uno con la fecha
-- ya pasada que sigue ABIERTO (a propósito: RN06 lo excluye por la fecha) y uno CERRADO
-- (RN06: no admite reservas aunque su fecha sea futura).
-- -----------------------------------------------------------------------------
INSERT INTO lote_animal (id_lote_animal, id_producto, fecha_entrega, cupo_total, cupo_disponible, precio_unitario, estado, id_usuario_registro) VALUES
  (1, 1, CURRENT_DATE + INTERVAL  7 DAY, 2000, 2000,  3.20, 'ABIERTO', NULL),
  (2, 1, CURRENT_DATE + INTERVAL 14 DAY, 2000, 2000,  3.20, 'ABIERTO', NULL),
  (3, 1, CURRENT_DATE + INTERVAL 21 DAY, 1500, 1500,  3.30, 'ABIERTO', NULL),
  (4, 2, CURRENT_DATE + INTERVAL 10 DAY,   60,   60, 28.00, 'ABIERTO', NULL),
  (5, 2, CURRENT_DATE + INTERVAL 30 DAY,   80,   80, 30.00, 'ABIERTO', NULL),
  (6, 1, CURRENT_DATE - INTERVAL  3 DAY, 1000, 1000,  3.20, 'ABIERTO', NULL),
  (7, 2, CURRENT_DATE + INTERVAL 20 DAY,   40,   40, 29.00, 'CERRADO', NULL);

-- -----------------------------------------------------------------------------
-- Existencias (RF12) con vencimientos variados para probar RN02 y RN03:
--   producto 8  : una partida vence en 10 días (no vendible) y otra en 200 días (vendible)
--   producto 9  : partidas a 20 y 300 días (FEFO consume primero la de 20)
--   producto 10 : su única partida vence en 8 días -> stock físico 6, stock vendible 0
--   producto 11 : una partida ya venció hace 5 días y otra vence en 180 días
--   producto 12 : partidas a 14 días (no vendible), 15 días (vendible: el límite exacto) y 365; en un pedido
--                 con pollitos del lote 1 (entrega a 7 días) solo la de 365 es vendible (RN03 al recojo)
--   producto 6  : grano sin fecha de vencimiento
--   producto 5  : 25 sacos con stock mínimo 30 -> inventario crítico (HU015)
-- -----------------------------------------------------------------------------
INSERT INTO existencia (id_existencia, id_producto, lote_fabricante, fecha_vencimiento, cantidad) VALUES
  ( 1,  3, 'BI-2611',  CURRENT_DATE + INTERVAL 120 DAY,  60),
  ( 2,  4, 'BE-2611',  CURRENT_DATE + INTERVAL 150 DAY,  80),
  ( 3,  5, 'BC-2610',  CURRENT_DATE + INTERVAL  90 DAY,  25),
  ( 4,  6, 'SIN-LOTE', NULL,                            120),
  ( 5,  7, 'MM-2611',  CURRENT_DATE + INTERVAL  45 DAY,  40),
  ( 6,  8, 'ENR-0425', CURRENT_DATE + INTERVAL  10 DAY,  12),
  ( 7,  8, 'ENR-0926', CURRENT_DATE + INTERVAL 200 DAY,  30),
  ( 8,  9, 'OXI-1125', CURRENT_DATE + INTERVAL  20 DAY,  15),
  ( 9,  9, 'OXI-0826', CURRENT_DATE + INTERVAL 300 DAY,  50),
  (10, 10, 'NC-1126',  CURRENT_DATE + INTERVAL   8 DAY,   6),
  (11, 11, 'CB-0525',  CURRENT_DATE - INTERVAL   5 DAY,   4),
  (12, 11, 'CB-0526',  CURRENT_DATE + INTERVAL 180 DAY,  40),
  (13, 12, 'AD-1125A', CURRENT_DATE + INTERVAL  14 DAY,  10),
  (14, 12, 'AD-1125B', CURRENT_DATE + INTERVAL  15 DAY,   5),
  (15, 12, 'AD-1127',  CURRENT_DATE + INTERVAL 365 DAY,  24);

-- Kárdex: cada existencia nace con su ENTRADA, de modo que SUM(cantidad) cuadra desde el inicio
INSERT INTO movimiento_inventario (id_existencia, tipo, cantidad, motivo, id_usuario)
SELECT id_existencia, 'ENTRADA', cantidad, 'Carga inicial de datos de ejemplo', NULL
  FROM existencia
 ORDER BY id_existencia;
