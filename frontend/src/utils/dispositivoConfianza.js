// Token de «dispositivo de confianza» de este navegador, por cuenta (correo).
// Solo sirve junto con la contraseña correcta y lo valida el servidor (15 días,
// solo Director, Administrativo y Docente). Si el almacenamiento del navegador no
// está disponible, simplemente se pide el código de 6 dígitos como siempre.
const CLAVE = 'dispositivosConfianza';

const leerTodo = () => {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE) || '{}');
    return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
  } catch { return {}; }
};
const guardarTodo = (v) => {
  try {
    if (Object.keys(v).length) localStorage.setItem(CLAVE, JSON.stringify(v));
    else localStorage.removeItem(CLAVE);
  } catch { /* sin almacenamiento: no pasa nada */ }
};
const clave = (email) => String(email || '').trim().toLowerCase();

export const tokenDispositivo = (email) => {
  const t = leerTodo()[clave(email)];
  return typeof t === 'string' ? t : undefined;
};

export const guardarTokenDispositivo = (email, token) => {
  if (!email || typeof token !== 'string') return;
  guardarTodo({ ...leerTodo(), [clave(email)]: token });
};

export const olvidarTokenDispositivo = (email) => {
  const todo = leerTodo();
  if (!(clave(email) in todo)) return;
  delete todo[clave(email)];
  guardarTodo(todo);
};
