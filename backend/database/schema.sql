-- =============================================================================
-- Sistema web para una tienda agropecuaria ("Tu Tienda Agropecuaria de Confianza")
-- Módulo 1: usuarios, clientes y bitácora de consultas a json.pe  (MySQL 8.0.16+)
-- Las tablas Producto, Categoria, LoteAnimal, Pedido y DetallePedido se agregan
-- en los siguientes módulos (RF04 - RF12).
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

-- Usuario de aplicación con permisos mínimos (no usar root en el backend).
-- Reemplace la clave antes de ejecutar.
-- CREATE USER 'tienda_agro_app'@'localhost' IDENTIFIED BY 'cambie_esta_clave';
-- GRANT SELECT, INSERT, UPDATE ON tienda_agro.* TO 'tienda_agro_app'@'localhost';
