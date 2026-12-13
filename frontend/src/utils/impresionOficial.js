// Impresión de los documentos oficiales (components/notas/ImpresionOficial.jsx)

/**
 * Imprime el documento oficial ya dibujado: espera las imágenes, oculta la
 * aplicación solo durante la impresión y la restaura al terminar.
 */
export async function imprimirDocumentoOficial() {
  await Promise.all([...document.querySelectorAll('.impresion-oficial img')]
    .map((img) => (img.complete ? null : new Promise((ok) => { img.onload = ok; img.onerror = ok; }))));
  const html = document.documentElement;
  const terminar = () => { html.classList.remove('imprimiendo-oficial'); window.removeEventListener('afterprint', terminar); };
  window.addEventListener('afterprint', terminar);
  html.classList.add('imprimiendo-oficial');
  window.print();
  terminar();
}
