// SPDX-License-Identifier: Apache-2.0
// Caller-assigned pseudonymous labels, never inferred business identities.
export function validReference(value){
 return typeof value==='string'&&/^[A-Za-z][A-Za-z0-9_-]{0,39}$/.test(value)&&
  !/\d{10}/.test(value.replace(/[-_]/g,''));
}
export function validateReferences(values,count){
 if(!Array.isArray(values)||values.length!==count||!values.every(validReference)||
  new Set(values.map(v=>v.toLowerCase())).size!==values.length)
  throw new Error('Provide one unique pseudonymous reference per business number.');
 return [...values];
}
