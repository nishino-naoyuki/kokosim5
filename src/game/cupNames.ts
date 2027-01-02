/** 前の版で保存した文字を、今の名前にそろえる。大会の名前（試合の題名や日記）と、特性に変えてなくした性格「ムードメーカー」 */
export const renameCups = (saved: string): string => saved
  .replace(/([夏春]の)(?:甲子園|大志園)/g, '$1甲陽園')
  // しばらくの間「由子園」と出していた。球場は、球場をひく名前に戻す
  .replaceAll('由子園球場', '阪神甲子園球場')
  .replaceAll('由子園', '甲陽園')
  .replaceAll('"personality":"MOODMAKER"', '"personality":"SHOWOFF"');
