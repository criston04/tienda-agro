'use client';

import { useEffect, useState } from 'react';
import { api } from './api';

export function useConsulta(ruta, token) {
  const [revision, setRevision] = useState(0);
  const [respuesta, setRespuesta] = useState(null);

  useEffect(() => {
    if (!ruta) return;
    let activa = true;
    api(ruta, { token }).then(
      (datos) => { if (activa) setRespuesta({ ruta, token, revision, datos }); },
      (error) => { if (activa) setRespuesta({ ruta, token, revision, error }); }
    );
    return () => { activa = false; };
  }, [ruta, token, revision]);

  const vigente = respuesta?.ruta === ruta && respuesta.token === token && respuesta.revision === revision;
  return {
    datos: vigente ? respuesta.datos : null,
    error: vigente ? respuesta.error : null,
    cargando: Boolean(ruta && !vigente),
    recargar: () => setRevision((valor) => valor + 1),
  };
}
