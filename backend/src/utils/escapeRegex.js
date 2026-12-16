/**
 * Escape user input before using it in a MongoDB $regex / RegExp.
 * Unescaped search text like "(" or "[" threw 500s, and crafted patterns allow ReDoS.
 */
module.exports = (value) => String(value ?? '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
