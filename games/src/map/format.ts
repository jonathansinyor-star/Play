export const number = new Intl.NumberFormat('he-IL')
export const kmText = (km: number) =>
  km < 1 ? 'פחות מקילומטר' : `${number.format(km < 10 ? Math.round(km * 10) / 10 : Math.round(km))} ק״מ`
