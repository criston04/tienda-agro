import { test } from 'node:test';
import assert from 'node:assert/strict';
import { digitoVerificadorRucValido, validarDni, validarDocumento, validarRuc } from '../src/dto/DocumentoDTO.js';
import { validarRegistroCliente } from '../src/dto/ClienteDTO.js';

const errorDeEntrada = (fn, fragmento) =>
  assert.throws(fn, (err) => err.tipo === 'ENTRADA' && err.status === 400 && err.message.includes(fragmento));

test('RUC públicos conocidos tienen dígito verificador válido', () => {
  for (const ruc of ['20552103816', '20131312955', '20100070970']) {
    assert.equal(digitoVerificadorRucValido(ruc), true, ruc);
  }
  assert.equal(digitoVerificadorRucValido('20552103817'), false);
});

test('validarRuc acepta un RUC válido y recorta espacios', () => {
  assert.equal(validarRuc(' 20552103816 '), '20552103816');
});

test('validarRuc rechaza longitud, prefijo y dígito verificador', () => {
  errorDeEntrada(() => validarRuc('2055210381'), '11 dígitos');
  errorDeEntrada(() => validarRuc(''), 'Debe indicar');
  errorDeEntrada(() => validarRuc('30552103816'), 'iniciar con');
  errorDeEntrada(() => validarRuc('20552103817'), 'último dígito');
});

test('los mensajes de error no repiten el dato recibido', () => {
  assert.throws(() => validarRuc('2055210381'), (err) => !err.message.includes('2055210381'));
});

test('validarDni exige exactamente 8 dígitos', () => {
  assert.equal(validarDni('12345678'), '12345678');
  errorDeEntrada(() => validarDni('1234567'), '8 dígitos');
  errorDeEntrada(() => validarDni('1234567A'), '8 dígitos');
});

test('validarDocumento rechaza tipos desconocidos', () => {
  errorDeEntrada(() => validarDocumento('PASAPORTE', '123'), 'RUC o DNI');
});

test('validarRegistroCliente acumula los errores por campo', () => {
  assert.throws(
    () => validarRegistroCliente({ tipoDocumento: 'DNI', numeroDocumento: '123', telefono: 'abc' }),
    (err) => Boolean(err.campos.numeroDocumento && err.campos.telefono && err.campos.rubroPecuario)
  );
});

test('validarRegistroCliente normaliza el registro válido', () => {
  const r = validarRegistroCliente({
    tipoDocumento: 'DNI', numeroDocumento: '12345678', telefono: '962 123-456',
    rubroPecuario: 'AVICULTURA', direccion: '  Jr. Ficticio 123 ', nombreManual: 'juan perez',
  });
  assert.deepEqual(r, {
    tipoDocumento: 'DNI', numeroDocumento: '12345678', telefono: '962123456',
    rubroPecuario: 'AVICULTURA', direccion: 'Jr. Ficticio 123', nombreManual: 'JUAN PEREZ',
  });
});
