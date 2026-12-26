// Looking up something by a name that came from outside (the address bar, storage). A plain table answers to 'toString' and
// 'constructor' as well, through its prototype, so such a name must be asked for here. server/storagetest.mjs checks it.
export const own = (table, name) => name != null && Object.prototype.hasOwnProperty.call(table, name);
// the name if the table has it, or else the fallback
export const pickKey = (table, name, fallback = null) => own(table, name) ? name : fallback;
