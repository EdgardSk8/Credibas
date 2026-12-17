/**
 * Datos de cobro de la suscripción: WhatsApp de pagos, billetera móvil y cuentas
 * LAFISE. Se centralizan aquí para que Suscripción y Planes muestren lo mismo.
 */

/** Número de WhatsApp de pagos; formato internacional sin «+» ni espacios. */
export const PAYMENT_WHATSAPP_NUMBER = '50584774288';

/** Número visible de WhatsApp de pagos, con prefijo internacional. */
export const PAYMENT_WHATSAPP_DISPLAY = '+505 84774288';

/**
 * Billetera móvil Banpro: número al que se envía el pago y enlaces para abrir la
 * app según el dispositivo (Android, iOS o web).
 */
export const BILLETERA_MOVIL = {
  number: '+505 84774288',
  app: {
    android: 'https://play.google.com/store/apps/details?id=ni.com.banprogrupopromerica.billeteramovil',
    ios: 'https://apps.apple.com/app/id1614485126',
    web: 'https://www.banprogrupopromerica.com.ni/canales-de-atencion/billetera-movil/',
  },
} as const;

/** Datos de transferencia LAFISE y enlace a LAFISE Digital. */
export const LAFISE = {
  holder: 'Edgard José Téllez Munguía',
  amigoCordobas: '140074484',
  iban: 'NI08BCCE00000000000140074484',
  banproWallet: '8477 4288',
  appUrl: 'https://digital.lafise.com/',
} as const;

/** Enlace para abrir la app de Billetera Móvil según el navegador actual. */
export function billeteraMovilUrl(userAgent: string = navigator.userAgent): string {
  if (/android/i.test(userAgent)) return BILLETERA_MOVIL.app.android;
  if (/iphone|ipad|ipod/i.test(userAgent)) return BILLETERA_MOVIL.app.ios;
  return BILLETERA_MOVIL.app.web;
}

/** URL de WhatsApp con el mensaje prellenado al número de pagos. */
export function paymentWhatsAppUrl(message: string): string {
  return `https://wa.me/${PAYMENT_WHATSAPP_NUMBER}?text=${encodeURIComponent(message)}`;
}
