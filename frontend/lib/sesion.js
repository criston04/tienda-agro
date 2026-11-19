'use client';

import { useSyncExternalStore } from 'react';

/**
 * Sesión del usuario en sessionStorage: se borra al cerrar la pestaña, lo que reduce la
 * exposición del JWT frente a localStorage en equipos compartidos del mostrador.
 */
const CLAVE = 'tienda-agro:sesion';
const EVENTO = 'tienda-agro:sesion-cambio';

let ultimo = { crudo: undefined, valor: null };

function expirado(token) {
  try {
    const carga = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    return typeof carga.exp === 'number' && carga.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

function leer() {
  let crudo = null;
  try {
    crudo = window.sessionStorage.getItem(CLAVE);
  } catch {
    crudo = null;
  }
  if (crudo !== ultimo.crudo) {
    let valor = null;
    try {
      valor = crudo ? JSON.parse(crudo) : null;
    } catch {
      valor = null;
    }
    ultimo = { crudo, valor };
  }
  if (ultimo.valor && expirado(ultimo.valor.token)) return null;
  return ultimo.valor;
}

function suscribir(avisar) {
  window.addEventListener(EVENTO, avisar);
  window.addEventListener('storage', avisar);
  return () => {
    window.removeEventListener(EVENTO, avisar);
    window.removeEventListener('storage', avisar);
  };
}

export function guardarSesion({ token, usuario }) {
  try {
    window.sessionStorage.setItem(CLAVE, JSON.stringify({ token, usuario }));
  } catch {
    // Sin almacenamiento disponible: la sesión dura solo mientras la página esté abierta
  }
  window.dispatchEvent(new Event(EVENTO));
}

export function cerrarSesion() {
  try {
    window.sessionStorage.removeItem(CLAVE);
  } catch {
    // nada que borrar
  }
  window.dispatchEvent(new Event(EVENTO));
}

// Devuelve { token, usuario } o null. En el servidor (exportación estática) siempre es null.
export function useSesion() {
  return useSyncExternalStore(suscribir, leer, () => null);
}

export const esPersonal = (sesion) => ['VENDEDOR', 'ADMIN'].includes(sesion?.usuario?.rol);
