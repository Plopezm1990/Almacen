(function () {
  'use strict';
  if (window.__pm11CompraMobileP10V1) return;
  window.__pm11CompraMobileP10V1 = true;

  var css = `
@media (max-width: 767px) {
  html, body, #root {
    width: 100% !important;
    max-width: 100vw !important;
    overflow-x: hidden !important;
  }

  .pm11-compra-mobile-form {
    width: calc(100vw - 32px) !important;
    max-width: calc(100vw - 32px) !important;
    margin-left: auto !important;
    margin-right: auto !important;
    box-sizing: border-box !important;
    overflow: hidden !important;
  }

  .pm11-compra-mobile-form,
  .pm11-compra-mobile-form * {
    box-sizing: border-box !important;
    min-width: 0 !important;
  }

  .pm11-compra-mobile-form select,
  .pm11-compra-mobile-form input,
  .pm11-compra-mobile-form textarea,
  .pm11-compra-mobile-form button {
    max-width: 100% !important;
  }

  .pm11-compra-mobile-line {
    display: grid !important;
    grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
    gap: 8px !important;
    width: 100% !important;
    max-width: 100% !important;
    align-items: center !important;
  }

  .pm11-compra-mobile-line > select,
  .pm11-compra-mobile-line > [data-pm11-product-control='1'] {
    grid-column: 1 / -1 !important;
    width: 100% !important;
  }

  .pm11-compra-mobile-line input[type='number'],
  .pm11-compra-mobile-line input[inputmode='decimal'],
  .pm11-compra-mobile-line input[inputmode='numeric'] {
    width: 100% !important;
    max-width: 100% !important;
  }

  .pm11-compra-field-wrap {
    display: flex !important;
    flex-direction: column !important;
    gap: 6px !important;
    min-width: 0 !important;
  }

  .pm11-compra-field-label {
    display: block !important;
    color: #b7c2b7 !important;
    font-size: 13px !important;
    font-weight: 700 !important;
    line-height: 1.2 !important;
  }

  .pm11-compra-mobile-line > button,
  .pm11-compra-delete-line {
    grid-column: 1 / -1 !important;
    width: fit-content !important;
    min-height: 36px !important;
    padding: 6px 10px !important;
    justify-self: start !important;
  }
}
`;

  var style = document.createElement('style');
  style.id = 'pm11-compra-mobile-p10-v1-style';
  style.textContent = "@layer base, componentes, disenos, impresion;@layer componentes{" + css + "}"; // AP-5D: en capa
  document.head.appendChild(style);

  function norm(v) {
    return String(v || '').trim().replace(/\s+/g, ' ').toLowerCase();
  }

  function exactText(el, text) {
    return !!el && norm(el.textContent) === norm(text);
  }

  function findForm() {
    var nodes = Array.from(document.querySelectorAll('h1,h2,h3,h4,strong,b,div'));
    var heading = nodes.find(function (el) {
      return el.children.length === 0 && exactText(el, 'Nuevo pedido');
    });
    if (!heading) return null;

    var p = heading;
    for (var i = 0; i < 8 && p; i += 1, p = p.parentElement) {
      var text = norm(p.innerText || p.textContent);
      if (text.indexOf('productos del pedido') !== -1 && text.indexOf('crear pedido') !== -1) return p;
    }
    return null;
  }

  function labelInput(input, text, aria) {
    if (!input || input.dataset.pm11Labeled === '1') return;
    var wrap = document.createElement('div');
    wrap.className = 'pm11-compra-field-wrap';
    input.parentNode.insertBefore(wrap, input);
    var label = document.createElement('span');
    label.className = 'pm11-compra-field-label';
    label.textContent = text;
    wrap.appendChild(label);
    wrap.appendChild(input);
    input.setAttribute('aria-label', aria);
    input.dataset.pm11Labeled = '1';
  }

  // El producto de cada línea se elige con el selector único (.la-selector-producto, INV-33 fase 5) o,
  // en versiones anteriores, con un <select>: los dos cuentan como control de producto.
  var CONTROL = "select, .la-selector-producto";

  function markProductLines(form) {
    var selects = Array.from(form.querySelectorAll(CONTROL));
    selects.forEach(function (select) {
      var row = select.parentElement;
      for (var i = 0; i < 5 && row && row !== form; i += 1, row = row.parentElement) {
        var numeric = Array.from(row.querySelectorAll("input[type='number'],input[inputmode='decimal'],input[inputmode='numeric']"));
        var rowSelects = row.querySelectorAll(CONTROL);
        if (numeric.length >= 1 && rowSelects.length === 1) {
          row.classList.add('pm11-compra-mobile-line');
          var hijo = select;
          while (hijo.parentElement && hijo.parentElement !== row) hijo = hijo.parentElement;
          hijo.setAttribute('data-pm11-product-control', '1');
          labelInput(numeric[0], 'Cantidad', 'Cantidad del producto');
          if (numeric[1]) labelInput(numeric[1], 'Precio unitario (€)', 'Precio unitario en euros');
          var candidates = Array.from(row.querySelectorAll('button,[role="button"]')).filter(function (el) {
            return !el.closest('.la-selector-producto');
          });
          var deleteButton = candidates.find(function (el) {
            var current = norm(el.textContent);
            var aria = norm(el.getAttribute('aria-label'));
            var title = norm(el.getAttribute('title'));
            return current === '×' || current === 'x' || current === '✕' || aria.indexOf('eliminar') !== -1 || title.indexOf('eliminar') !== -1;
          }) || (candidates.length === 1 ? candidates[0] : null);
          if (deleteButton && !deleteButton.dataset.pm11DeleteLabeled) {
            deleteButton.classList.add('pm11-compra-delete-line');
            deleteButton.setAttribute('aria-label', 'Eliminar producto del pedido');
            deleteButton.setAttribute('title', 'Eliminar producto');
            deleteButton.textContent = '× Eliminar';
            deleteButton.dataset.pm11DeleteLabeled = '1';
          }
          break;
        }
      }
    });
  }

  function apply() {
    if (window.innerWidth > 767) return;
    var form = findForm();
    if (!form) return;
    form.classList.add('pm11-compra-mobile-form');
    markProductLines(form);
    if (window.scrollX !== 0) window.scrollTo(0, window.scrollY);
  }

  var scheduled = false;
  function schedule() {
    if (scheduled) return;
    scheduled = true;
    requestAnimationFrame(function () {
      scheduled = false;
      apply();
    });
  }

  new MutationObserver(schedule).observe(document.documentElement, { childList: true, subtree: true });
  window.addEventListener('resize', schedule, { passive: true });
  window.addEventListener('pageshow', schedule);
  schedule();
})();
