/** 大会の名前を変える前に保存した文字（試合の題名や日記）を、新しい名前にそろえる */
export const renameCups = (saved: string): string => saved.replace(/([夏春]の)(?:甲子園|大志園)/g, '$1由子園');
