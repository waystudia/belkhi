// Store large local attachments outside the limited text quota. Old embedded files
// stay readable. The database key always includes the current workspace.
export function documentStorage(scope, download) {
  function transaction(action, key, file) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open('belkhi-local-files', 1);
      open.onupgradeneeded = () => open.result.createObjectStore('files');
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        try {
          const tx = db.transaction('files', action === 'get' ? 'readonly' : 'readwrite');
          const store = tx.objectStore('files');
          const id = [scope, key];
          const request = action === 'put' ? store.put(file, id) : store[action](id);
          tx.oncomplete = () => resolve(request.result);
          tx.onabort = () => reject(tx.error);
        } catch (e) {
          reject(e);
        } finally {
          db.close();
        }
      };
    });
  }
  const remove = (key) => key?.startsWith('idb:') && transaction('delete', key).catch(() => {});
  return {
    remove,
    async write(file) {
      const key = 'idb:' + crypto.randomUUID();
      try {
        await transaction('put', key, { type: file.type, bytes: await file.arrayBuffer() });
        return { name: file.name, type: file.type, url: key };
      } catch {
        throw Error('Файл не сохранён. Проверьте свободное место и разрешение хранить данные сайта.');
      }
    },
    async read(key) {
      let entry = await transaction('get', key);
      if (!entry && download) {
        entry = await download(key);
        if (entry?.bytes) await transaction('put', key, entry).catch(() => {});
      }
      const blob = entry?.bytes ? new Blob([entry.bytes], { type: entry.type }) : entry;
      if (!(blob instanceof Blob)) throw Error('Файл недоступен в этом браузере.');
      return blob;
    },
  };
}
