-- =============================================================================
-- Sistema web para una tienda agropecuaria ("Tu Tienda Agropecuaria de Confianza")
-- Esquema de los sprints 1 a 3 (MySQL 8.0.16+).
-- =============================================================================

CREATE DATABASE IF NOT EXISTS tienda_agro
  CHARACTER SET utf8mb4 COLLATE utf8mb4_spanish_ci;
USE tienda_agro;

-- Usuarios del sistema: cliente/productor, vendedor y administrador (RF02, RF13)
CREATE TABLE usuario (
  id_usuario      INT AUTO_INCREMENT PRIMARY KEY,
  nombre          VARCHAR(200) NOT NULL,
  email           VARCHAR(120) NOT NULL,
  password_hash   CHAR(60)     NOT NULL,              -- bcrypt (RNF01)
  rol             ENUM('CLIENTE','VENDEDOR','ADMIN') NOT NULL DEFAULT 'CLIENTE',
  activo          TINYINT(1)   NOT NULL DEFAULT 1,
  fecha_registro  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_usuario_email UNIQUE (email)
) ENGINE=InnoDB;

-- Clientes productores y criadores (RF01, RF03). Solo se guardan los campos necesarios
-- (Ley N.° 29733): nunca el JSON completo de la API ni el token.
CREATE TABLE cliente (
  id_cliente             INT AUTO_INCREMENT PRIMARY KEY,
  id_usuario             INT          NULL,           -- NULL si se registró en mostrador sin cuenta
  tipo_documento         ENUM('RUC','DNI') NOT NULL,
  numero_documento       VARCHAR(11)  NOT NULL,
  nombre_o_razon_social  VARCHAR(200) NOT NULL,
  estado_sunat           VARCHAR(40)  NULL,           -- solo RUC: ACTIVO, BAJA, SUSPENSION TEMPORAL...
  condicion_sunat        VARCHAR(20)  NULL,           -- solo RUC: HABIDO, NO HABIDO
  direccion              VARCHAR(255) NOT NULL,
  ubigeo                 CHAR(6)      NULL,
  telefono               VARCHAR(16)  NULL,
  rubro_pecuario         ENUM('AVICULTURA','CUNICULTURA','CRIANZA_FAMILIAR','MIXTO','OTRO') NOT NULL,
  origen_datos           ENUM('API','MANUAL') NOT NULL,
  fecha_registro         DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_ultima_verif     DATETIME     NULL,           -- última confirmación contra SUNAT/RENIEC
  CONSTRAINT uq_cliente_documento UNIQUE (numero_documento),
  CONSTRAINT uq_cliente_usuario   UNIQUE (id_usuario),
  CONSTRAINT fk_cliente_usuario   FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario) ON DELETE SET NULL,
  CONSTRAINT chk_cliente_documento CHECK (
    (tipo_documento = 'RUC' AND numero_documento REGEXP '^[0-9]{11}$') OR
    (tipo_documento = 'DNI' AND numero_documento REGEXP '^[0-9]{8}$')
  ),
  -- Un dato de origen API siempre tiene fecha de verificación
  CONSTRAINT chk_cliente_origen CHECK (origen_datos = 'MANUAL' OR fecha_ultima_verif IS NOT NULL)
) ENGINE=InnoDB;

CREATE INDEX idx_cliente_nombre ON cliente (nombre_o_razon_social);

-- Bitácora de cada consulta a json.pe: auditoría y medición del servicio (RF14, RNF02).
-- Se relaciona con cliente por el número de documento, no por clave foránea: la consulta
-- ocurre antes de que el cliente exista y también se registran los intentos fallidos.
CREATE TABLE consulta_api (
  id_consulta           BIGINT AUTO_INCREMENT PRIMARY KEY,
  id_usuario            INT          NULL,            -- NULL: consulta anónima durante el autorregistro (HU01)
  endpoint              VARCHAR(20)  NOT NULL,        -- /ruc o /dni
  documento_consultado  VARCHAR(20)  NOT NULL,        -- admite entradas inválidas para auditarlas
  fecha_hora            DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  codigo_http           SMALLINT     NULL,            -- NULL cuando no hubo respuesta (red, tiempo)
  exito                 TINYINT(1)   NOT NULL,
  tipo_error            ENUM('NINGUNO','ENTRADA','CONFIGURACION','HTTP','RED','TIEMPO','CONTRATO','INESPERADO')
                        NOT NULL DEFAULT 'NINGUNO',
  mensaje               VARCHAR(255) NULL,            -- nunca contiene el token ni el cuerpo completo
  duracion_ms           INT          NULL,
  CONSTRAINT fk_consulta_usuario FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario) ON DELETE SET NULL
) ENGINE=InnoDB;

CREATE INDEX idx_consulta_fecha     ON consulta_api (fecha_hora);
CREATE INDEX idx_consulta_documento ON consulta_api (documento_consultado);

-- =============================================================================
-- SPRINT 2 - CATÁLOGO (RF04, RF05, HU003, HU004, RNF05)
-- =============================================================================

-- Familias de productos administrables desde el panel (RF04, RNF05).
-- tipo_control decide qué reglas aplican a sus productos, sin cablear nombres de
-- categorías en el código (principio abierto/cerrado):
--   LOTE_ANIMAL            se vende por lotes con cupo y fecha de entrega (RN01, RN05, RN06, RN07)
--   STOCK                  se vende contra existencias físicas (RN02); una existencia con fecha no se vende
--                          si vence en menos de 15 días (directriz §3); una sin fecha siempre es vendible
--   STOCK_CON_VENCIMIENTO  además exige fecha de vencimiento en cada existencia (RN03)
--   Los 15 días se cuentan desde la fecha de recojo del pedido (MIN(fecha_entrega) de sus lotes) o, si no tiene
--   lotes, desde hoy (ronda 2 de verificación)
CREATE TABLE categoria (
  id_categoria    INT AUTO_INCREMENT PRIMARY KEY,
  nombre          VARCHAR(80)  NOT NULL,
  descripcion     VARCHAR(255) NULL,
  tipo_control    ENUM('LOTE_ANIMAL','STOCK','STOCK_CON_VENCIMIENTO') NOT NULL,
  orden           SMALLINT     NOT NULL DEFAULT 0,    -- posición en el catálogo (HU003)
  activo          TINYINT(1)   NOT NULL DEFAULT 1,    -- baja lógica: las categorías no se borran
  fecha_registro  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_categoria_nombre UNIQUE (nombre)
) ENGINE=InnoDB;

-- Catálogo de productos (RF04; HU003: categoría, foto, precio unitario y descripción).
-- En los productos LOTE_ANIMAL, precio_unitario es referencial: el precio de venta es el
-- del lote elegido (lote_animal.precio_unitario, RF11).
CREATE TABLE producto (
  id_producto             INT AUTO_INCREMENT PRIMARY KEY,
  id_categoria            INT           NOT NULL,
  nombre                  VARCHAR(120)  NOT NULL,
  descripcion             VARCHAR(500)  NOT NULL,                 -- HU003
  imagen_url              VARCHAR(255)  NULL,                     -- HU003 (foto); NULL = imagen genérica
  precio_unitario         DECIMAL(10,2) NOT NULL,                 -- soles, por unidad de venta
  unidad_medida           VARCHAR(30)   NOT NULL,                 -- 'unidad', 'saco de 40 kg' (HU004: presentación)
  cantidad_minima_pedido  INT           NOT NULL DEFAULT 1,       -- RN07: 25 en pollitos BB (dato, no código)
  stock_minimo            INT           NOT NULL DEFAULT 0,       -- RF12, HU015: alerta de inventario crítico
  activo                  TINYINT(1)    NOT NULL DEFAULT 1,       -- baja lógica: los productos no se borran
  fecha_registro          DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT uq_producto_nombre     UNIQUE (nombre),
  CONSTRAINT fk_producto_categoria  FOREIGN KEY (id_categoria) REFERENCES categoria (id_categoria) ON DELETE RESTRICT,
  CONSTRAINT chk_producto_precio    CHECK (precio_unitario > 0),
  CONSTRAINT chk_producto_minimo    CHECK (cantidad_minima_pedido >= 1),   -- RN07
  CONSTRAINT chk_producto_stock_min CHECK (stock_minimo >= 0)
) ENGINE=InnoDB;

-- Consulta del catálogo: filtra por categoría y activo, ordena por nombre (GET /api/productos)
CREATE INDEX idx_producto_catalogo ON producto (id_categoria, activo, nombre);

-- Ficha técnica (RF05, HU004): pares atributo/valor ordenados. Una familia nueva de
-- productos no exige cambiar el esquema (RNF05). Composición: la ficha no existe sin su
-- producto y se reemplaza completa al editarlo (Sprint 5), por eso ON DELETE CASCADE.
CREATE TABLE ficha_tecnica (
  id_ficha_tecnica  INT AUTO_INCREMENT PRIMARY KEY,
  id_producto       INT          NOT NULL,
  atributo          VARCHAR(60)  NOT NULL,            -- 'Aporte proteico', 'Especie de destino', 'Presentación'...
  valor             VARCHAR(255) NOT NULL,
  orden             SMALLINT     NOT NULL DEFAULT 0,
  CONSTRAINT uq_ficha_atributo UNIQUE (id_producto, atributo),     -- un atributo no se repite en la misma ficha
  CONSTRAINT fk_ficha_producto FOREIGN KEY (id_producto) REFERENCES producto (id_producto) ON DELETE CASCADE
) ENGINE=InnoDB;


-- =============================================================================
-- SPRINT 3 - LOTES, PEDIDOS E INVENTARIO MÍNIMO
-- (RF06, RF07, RF11, RF12; RN01, RN02, RN03, RN06, RN07, RN08, RN09; RNF08)
-- =============================================================================

-- Lotes de pollitos BB y camadas de conejos (RF06, RF11, HU005, HU010).
-- cupo_disponible es una redundancia controlada (= cupo_total menos lo reservado por pedidos
-- CONFIRMADO, EN_DESPACHO o ENTREGADO). Se guarda porque la reserva sin sobreventa (RN01,
-- RNF08) necesita una actualización atómica condicionada sobre UNA fila; los CHECK la
-- encierran en [0, cupo_total] y una consulta de cuadre detecta cualquier desvío.
CREATE TABLE lote_animal (
  id_lote_animal       INT AUTO_INCREMENT PRIMARY KEY,
  id_producto          INT           NOT NULL,                    -- producto de categoría LOTE_ANIMAL (lo verifica LoteService)
  fecha_entrega        DATE          NOT NULL,                    -- llegada o eclosión programada (RF11, RN06)
  cupo_total           INT           NOT NULL,                    -- cupo máximo del lote (RF11)
  cupo_disponible      INT           NOT NULL,                    -- cupos aún no reservados (RF06, RN01)
  precio_unitario      DECIMAL(10,2) NOT NULL,                    -- precio por animal en este lote (RF11, HU010)
  estado               ENUM('ABIERTO','CERRADO','CANCELADO') NOT NULL DEFAULT 'ABIERTO',
  id_usuario_registro  INT           NULL,                        -- administrador que lo programó; la API siempre lo informa (NULL: carga por guion)
  fecha_registro       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_actualizacion  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_lote_producto FOREIGN KEY (id_producto) REFERENCES producto (id_producto) ON DELETE RESTRICT,
  CONSTRAINT fk_lote_usuario  FOREIGN KEY (id_usuario_registro) REFERENCES usuario (id_usuario) ON DELETE RESTRICT,
  -- Un solo lote NO cancelado por producto y fecha (evita la doble programación, HU010).
  -- La expresión vale NULL en los cancelados y los NULL no chocan: se puede volver a
  -- programar la fecha de un lote que se canceló.
  CONSTRAINT uq_lote_producto_fecha UNIQUE (id_producto, fecha_entrega, (IF(estado = 'CANCELADO', NULL, 1))),
  -- Destino de la clave foránea compuesta de detalle_pedido (lote y producto deben coincidir)
  CONSTRAINT uq_lote_id_producto    UNIQUE (id_lote_animal, id_producto),
  CONSTRAINT chk_lote_cupo_total       CHECK (cupo_total > 0),
  CONSTRAINT chk_lote_cupo_disponible  CHECK (cupo_disponible >= 0),              -- RN01, RNF08: sin sobreventa
  CONSTRAINT chk_lote_cupo_tope        CHECK (cupo_disponible <= cupo_total),     -- RN04: no se devuelve de más
  CONSTRAINT chk_lote_precio           CHECK (precio_unitario > 0),
  -- Un lote con reservas no se cancela: primero se cancelan o reprograman sus pedidos (Sprint 4)
  CONSTRAINT chk_lote_cancelado_sin_reservas CHECK (estado <> 'CANCELADO' OR cupo_disponible = cupo_total)
) ENGINE=InnoDB;

-- Lotes abiertos con fecha futura (GET /api/lotes) y disponibilidad por producto
CREATE INDEX idx_lote_abierto  ON lote_animal (estado, fecha_entrega);
CREATE INDEX idx_lote_producto ON lote_animal (id_producto, estado, fecha_entrega);

-- Pedidos y reservas (RF07 a RF10). El estado es UNA columna ENUM: un pedido solo puede
-- estar en un estado a la vez (RN08). El código que ve el cliente (PED-000123) y la fecha
-- de recojo (la fecha de entrega más próxima de sus lotes) se calculan; no se guardan.
-- Redundancias controladas:
--   total               = suma de detalle_pedido.subtotal; se recalcula con una sentencia SQL
--                         en la misma transacción que cambia las líneas (nunca en JavaScript).
--   fecha_confirmacion  = momento del paso PENDIENTE -> CONFIRMADO; sirve a las ventas por
--                         periodo (RF14, HU015) y dos CHECK la mantienen coherente con el estado.
CREATE TABLE pedido (
  id_pedido            INT AUTO_INCREMENT PRIMARY KEY,
  id_cliente           INT           NOT NULL,                    -- a nombre de quién es el pedido (RF07)
  id_usuario_registro  INT           NOT NULL,                    -- quién lo registró: el cliente o el vendedor (RF07)
  estado               ENUM('PENDIENTE','CONFIRMADO','EN_DESPACHO','ENTREGADO','CANCELADO')
                       NOT NULL DEFAULT 'PENDIENTE',              -- RN08
  total                DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  fecha_registro       DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_confirmacion   DATETIME      NULL,
  fecha_actualizacion  DATETIME      NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_pedido_cliente FOREIGN KEY (id_cliente) REFERENCES cliente (id_cliente) ON DELETE RESTRICT,
  CONSTRAINT fk_pedido_usuario FOREIGN KEY (id_usuario_registro) REFERENCES usuario (id_usuario) ON DELETE RESTRICT,
  CONSTRAINT chk_pedido_total  CHECK (total >= 0),
  -- Un pedido pendiente nunca tiene fecha de confirmación...
  CONSTRAINT chk_pedido_pendiente_sin_fecha CHECK (estado <> 'PENDIENTE' OR fecha_confirmacion IS NULL),
  -- ...y uno confirmado, en despacho o entregado siempre la tiene
  CONSTRAINT chk_pedido_confirmado_con_fecha CHECK (
    estado NOT IN ('CONFIRMADO','EN_DESPACHO','ENTREGADO') OR fecha_confirmacion IS NOT NULL
  )
) ENGINE=InnoDB;

CREATE INDEX idx_pedido_cliente      ON pedido (id_cliente, fecha_registro);   -- "mis pedidos" (RF08, HU007)
CREATE INDEX idx_pedido_estado       ON pedido (estado, fecha_registro);       -- bandeja del vendedor (RF08)
CREATE INDEX idx_pedido_confirmacion ON pedido (fecha_confirmacion);           -- ventas del periodo (RF14, HU015)

-- Líneas del pedido (RF07). El precio se copia al guardar la línea (constancia de lo que el
-- cliente vio) y el subtotal es una columna generada: no puede desincronizarse.
CREATE TABLE detalle_pedido (
  id_detalle_pedido  INT AUTO_INCREMENT PRIMARY KEY,
  id_pedido          INT           NOT NULL,
  id_producto        INT           NOT NULL,
  id_lote_animal     INT           NULL,                          -- solo en reservas de animales (RN01)
  cantidad           INT           NOT NULL,
  precio_unitario    DECIMAL(10,2) NOT NULL,                      -- precio del lote o del producto al guardar la línea
  subtotal           DECIMAL(10,2) GENERATED ALWAYS AS (ROUND(cantidad * precio_unitario, 2)) STORED NOT NULL,
  CONSTRAINT fk_detalle_pedido   FOREIGN KEY (id_pedido) REFERENCES pedido (id_pedido) ON DELETE RESTRICT,
  CONSTRAINT fk_detalle_producto FOREIGN KEY (id_producto) REFERENCES producto (id_producto) ON DELETE RESTRICT,
  -- Clave compuesta: si la línea indica un lote, ese lote TIENE que ser del mismo producto
  -- (RN01, RN05: no se reserva un lote de conejos en una línea de pollitos)
  CONSTRAINT fk_detalle_lote     FOREIGN KEY (id_lote_animal, id_producto)
                                 REFERENCES lote_animal (id_lote_animal, id_producto) ON DELETE RESTRICT,
  -- Un producto (o un producto en un lote) aparece una sola vez en el pedido; COALESCE hace
  -- que también choquen dos líneas sin lote del mismo insumo
  CONSTRAINT uq_detalle_linea    UNIQUE (id_pedido, id_producto, (COALESCE(id_lote_animal, 0))),
  CONSTRAINT chk_detalle_cantidad CHECK (cantidad BETWEEN 1 AND 99999),
  CONSTRAINT chk_detalle_precio   CHECK (precio_unitario > 0)
) ENGINE=InnoDB;

-- Trazabilidad del pedido (RN08, RN05): una fila por la creación, por cada cambio de estado y
-- por cada reprogramación. Solo inserción. El CHECK de transiciones hace que la base se niegue
-- a REGISTRAR un salto no permitido; como el servicio escribe el historial en la misma
-- transacción que cambia pedido.estado, un salto inválido revierte todo. Límite declarado:
-- el CHECK protege la fila del historial, no un UPDATE directo a pedido.estado (eso lo
-- impide PedidoRepository.cambiarEstado con "WHERE estado = <estado anterior>").
CREATE TABLE historial_pedido (
  id_historial_pedido  BIGINT AUTO_INCREMENT PRIMARY KEY,
  id_pedido            INT          NOT NULL,
  evento               ENUM('CREACION','CAMBIO_ESTADO','REPROGRAMACION') NOT NULL,
  estado_anterior      ENUM('PENDIENTE','CONFIRMADO','EN_DESPACHO','ENTREGADO','CANCELADO') NULL,  -- NULL en la creación
  estado_nuevo         ENUM('PENDIENTE','CONFIRMADO','EN_DESPACHO','ENTREGADO','CANCELADO') NOT NULL,
  id_lote_origen       INT          NULL,                         -- solo en REPROGRAMACION (RN05)
  id_lote_destino      INT          NULL,                         -- solo en REPROGRAMACION (RN05)
  id_usuario           INT          NOT NULL,                     -- quién hizo el cambio
  fecha_hora           DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  observacion          VARCHAR(255) NULL,                         -- motivo de la cancelación, nota del despacho...
  CONSTRAINT fk_historial_pedido       FOREIGN KEY (id_pedido) REFERENCES pedido (id_pedido) ON DELETE RESTRICT,
  CONSTRAINT fk_historial_usuario      FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario) ON DELETE RESTRICT,
  CONSTRAINT fk_historial_lote_origen  FOREIGN KEY (id_lote_origen) REFERENCES lote_animal (id_lote_animal) ON DELETE RESTRICT,
  CONSTRAINT fk_historial_lote_destino FOREIGN KEY (id_lote_destino) REFERENCES lote_animal (id_lote_animal) ON DELETE RESTRICT,
  -- RN08: únicas flechas del diagrama de estados (las comparaciones con NULL se cierran de
  -- forma explícita, porque un CHECK que evalúa a NULL se da por cumplido)
  CONSTRAINT chk_historial_transicion CHECK (
    (evento = 'CREACION' AND estado_anterior IS NULL AND estado_nuevo = 'PENDIENTE') OR
    (evento <> 'CREACION' AND estado_anterior IS NOT NULL AND (
      (evento = 'CAMBIO_ESTADO'  AND estado_anterior = 'PENDIENTE'   AND estado_nuevo IN ('CONFIRMADO','CANCELADO')) OR
      (evento = 'CAMBIO_ESTADO'  AND estado_anterior = 'CONFIRMADO'  AND estado_nuevo IN ('EN_DESPACHO','CANCELADO')) OR
      (evento = 'CAMBIO_ESTADO'  AND estado_anterior = 'EN_DESPACHO' AND estado_nuevo = 'ENTREGADO') OR
      (evento = 'REPROGRAMACION' AND estado_anterior = 'CONFIRMADO'  AND estado_nuevo = 'CONFIRMADO')
    ))
  ),
  -- RN05: una reprogramación siempre dice de qué lote a qué lote; los demás eventos, nunca
  CONSTRAINT chk_historial_lotes CHECK (
    (evento = 'REPROGRAMACION' AND id_lote_origen IS NOT NULL AND id_lote_destino IS NOT NULL
                               AND id_lote_origen <> id_lote_destino) OR
    (evento <> 'REPROGRAMACION' AND id_lote_origen IS NULL AND id_lote_destino IS NULL)
  )
) ENGINE=InnoDB;

CREATE INDEX idx_historial_pedido ON historial_pedido (id_pedido, id_historial_pedido);

-- Existencias por producto, lote del fabricante y fecha de vencimiento (RF12, RN02, RN03).
-- cantidad es el saldo físico: redundancia controlada frente a la suma del kárdex, necesaria
-- para el descuento atómico condicionado; el CHECK impide el stock negativo (RNF08) y una
-- consulta de cuadre compara ambos.
CREATE TABLE existencia (
  id_existencia        INT AUTO_INCREMENT PRIMARY KEY,
  id_producto          INT          NOT NULL,                     -- producto de categoría STOCK o STOCK_CON_VENCIMIENTO
  lote_fabricante      VARCHAR(40)  NOT NULL DEFAULT 'SIN-LOTE',  -- lote impreso en el envase
  fecha_vencimiento    DATE         NULL,                         -- NULL solo en productos sin caducidad (grano a granel)
  cantidad             INT          NOT NULL,                     -- unidades de venta enteras (sacos, frascos, sobres)
  fecha_registro       DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  fecha_actualizacion  DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_existencia_producto  FOREIGN KEY (id_producto) REFERENCES producto (id_producto) ON DELETE RESTRICT,
  -- Un nuevo ingreso del mismo lote y vencimiento suma a la misma fila (Sprint 5); COALESCE
  -- hace que también choquen dos filas sin vencimiento
  CONSTRAINT uq_existencia_lote      UNIQUE (id_producto, lote_fabricante, (COALESCE(fecha_vencimiento, DATE '9999-12-31'))),
  CONSTRAINT chk_existencia_cantidad CHECK (cantidad >= 0)       -- RN02, RNF08: sin stock negativo
) ENGINE=InnoDB;

-- Kárdex (RF12): una fila por cada entrada, salida, ajuste o devolución. Solo inserción.
-- cantidad lleva signo, de modo que SUM(cantidad) por existencia es su saldo:
--   ENTRADA     ingreso de mercadería (+)
--   SALIDA      descuento al confirmar un pedido (-), siempre con id_pedido (RN02)
--   DEVOLUCION  reintegro al cancelar un pedido (+), siempre con id_pedido (RN04, Sprint 4)
--   AJUSTE      corrección manual (+ o -), siempre con motivo (Sprint 5)
CREATE TABLE movimiento_inventario (
  id_movimiento  BIGINT AUTO_INCREMENT PRIMARY KEY,
  id_existencia  INT          NOT NULL,
  tipo           ENUM('ENTRADA','SALIDA','AJUSTE','DEVOLUCION') NOT NULL,
  cantidad       INT          NOT NULL,                           -- con signo
  motivo         VARCHAR(255) NULL,
  id_pedido      INT          NULL,                               -- pedido que originó la salida o la devolución
  id_usuario     INT          NULL,                               -- quién lo registró; la API siempre lo informa (NULL: solo ENTRADA de la carga por guion)
  fecha_hora     DATETIME     NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_movimiento_existencia FOREIGN KEY (id_existencia) REFERENCES existencia (id_existencia) ON DELETE RESTRICT,
  CONSTRAINT fk_movimiento_pedido     FOREIGN KEY (id_pedido) REFERENCES pedido (id_pedido) ON DELETE RESTRICT,
  CONSTRAINT fk_movimiento_usuario    FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario) ON DELETE RESTRICT,
  CONSTRAINT chk_movimiento_signo CHECK (
    (tipo IN ('ENTRADA','DEVOLUCION') AND cantidad > 0) OR
    (tipo = 'SALIDA' AND cantidad < 0) OR
    (tipo = 'AJUSTE' AND cantidad <> 0)
  ),
  -- SALIDA y DEVOLUCION llevan pedido; ENTRADA y AJUSTE no (igualdad entre dos condiciones)
  CONSTRAINT chk_movimiento_pedido  CHECK ((tipo IN ('SALIDA','DEVOLUCION')) = (id_pedido IS NOT NULL)),
  CONSTRAINT chk_movimiento_motivo  CHECK (tipo <> 'AJUSTE' OR (motivo IS NOT NULL AND CHAR_LENGTH(TRIM(motivo)) >= 5)),
  CONSTRAINT chk_movimiento_usuario CHECK (tipo = 'ENTRADA' OR id_usuario IS NOT NULL)
) ENGINE=InnoDB;

CREATE INDEX idx_movimiento_existencia ON movimiento_inventario (id_existencia, id_movimiento);  -- kárdex de una existencia
CREATE INDEX idx_movimiento_fecha      ON movimiento_inventario (fecha_hora);                    -- kárdex por periodo


-- =============================================================================
-- PERMISOS DEL USUARIO DE LA APLICACIÓN (mínimo privilegio; no usar root en el backend)
-- Recomendación (objeción 2 de la especificación): reemplaza el GRANT global del comentario
-- de schema.sql para que las bitácoras sean de solo inserción. Ajuste la clave y la base.
-- =============================================================================
-- CREATE USER 'tienda_agro_app'@'localhost' IDENTIFIED BY 'cambie_esta_clave';
-- GRANT SELECT, INSERT, UPDATE         ON tienda_agro.usuario               TO 'tienda_agro_app'@'localhost';
-- GRANT SELECT, INSERT, UPDATE         ON tienda_agro.cliente               TO 'tienda_agro_app'@'localhost';
-- GRANT SELECT, INSERT                 ON tienda_agro.consulta_api          TO 'tienda_agro_app'@'localhost';
-- GRANT SELECT, INSERT, UPDATE         ON tienda_agro.categoria             TO 'tienda_agro_app'@'localhost';
-- GRANT SELECT, INSERT, UPDATE         ON tienda_agro.producto              TO 'tienda_agro_app'@'localhost';
-- GRANT SELECT, INSERT, UPDATE, DELETE ON tienda_agro.ficha_tecnica         TO 'tienda_agro_app'@'localhost';
-- GRANT SELECT, INSERT, UPDATE         ON tienda_agro.lote_animal           TO 'tienda_agro_app'@'localhost';
-- GRANT SELECT, INSERT, UPDATE         ON tienda_agro.pedido                TO 'tienda_agro_app'@'localhost';
-- GRANT SELECT, INSERT, UPDATE, DELETE ON tienda_agro.detalle_pedido        TO 'tienda_agro_app'@'localhost';
-- GRANT SELECT, INSERT                 ON tienda_agro.historial_pedido      TO 'tienda_agro_app'@'localhost';
-- GRANT SELECT, INSERT, UPDATE         ON tienda_agro.existencia            TO 'tienda_agro_app'@'localhost';
-- GRANT SELECT, INSERT                 ON tienda_agro.movimiento_inventario TO 'tienda_agro_app'@'localhost';
--
-- Cuenta SOLO de desarrollo para la suite T12 (npm run test:mysql; variables DB_USER_PRUEBA y
-- DB_PASSWORD_PRUEBA): borra y crea la base de pruebas, por eso no puede ser tienda_agro_app.
-- CREATE USER 'tienda_agro_prueba'@'localhost' IDENTIFIED BY 'cambie_esta_clave';
-- GRANT ALL PRIVILEGES ON tienda_agro_prueba.* TO 'tienda_agro_prueba'@'localhost';
