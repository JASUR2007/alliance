export function displayDate(value:string):string {
  return value.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g,'$3/$2/$1');
}
export function inputDate(value:string):string {
  const match=value.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  return match?`${match[3]}-${match[2]}-${match[1]}`:value;
}
