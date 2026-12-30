// Deixa uma Bíblia mínima instalada e favorita neste navegador, para os testes que não tratam do download.
exports.installBible = page => page.evaluate(() => new Promise((resolve, reject) => {
  localStorage.setItem('canvas-biblico-preferred-bible-version-v1', 'offline:acf');
  const request = indexedDB.open('teleios-offline-bibles-v1', 1);
  request.onupgradeneeded = () => request.result.createObjectStore('bibles', {keyPath: 'id'});
  request.onerror = reject;
  request.onsuccess = () => {
    const tx = request.result.transaction('bibles', 'readwrite'), verses = [1, 2, 3].map(number => ({number, text: `Texto de exemplo do versículo ${number}.`}));
    tx.objectStore('bibles').put({id: 'acf', abbreviation: 'ACF', name: 'Almeida Corrigida e Fiel', books: [{id: 'jo', name: 'João', chapters: [1, 2, 3].map(number => ({number, verses}))}]});
    tx.oncomplete = () => { request.result.close(); resolve(); };
  };
}));
