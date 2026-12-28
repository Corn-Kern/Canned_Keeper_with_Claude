// Storage on the phone (IndexedDB). Nothing here leaves the device.
const NAME = 'can-keeper';
let opening;

function open() {
  return (opening ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(NAME, 1);
    req.onupgradeneeded = () => {
      req.result.createObjectStore('products', { keyPath: 'id' });
      req.result.createObjectStore('batches', { keyPath: 'id' });
    };
    req.onsuccess = () => {
      req.result.onclose = () => { opening = null; };
      resolve(req.result);
    };
    req.onerror = () => { opening = null; reject(req.error); };
  }));
}

export async function loadAll() {
  const tx = (await open()).transaction(['products', 'batches']);
  const all = (name) => new Promise((resolve, reject) => {
    const r = tx.objectStore(name).getAll();
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
  const [products, batches] = await Promise.all([all('products'), all('batches')]);
  return { products, batches };
}

/** Save everything in one step, so a failure can never leave half a change behind. */
export async function saveAll({ products, batches }) {
  const tx = (await open()).transaction(['products', 'batches'], 'readwrite');
  for (const [name, rows] of [['products', products], ['batches', batches]]) {
    const store = tx.objectStore(name);
    store.clear();
    rows.forEach((r) => store.put(r));
  }
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve;
    tx.onerror = tx.onabort = () => reject(tx.error);
  });
}
