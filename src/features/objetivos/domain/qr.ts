import QRCode from "qrcode";

const TOKEN_BASE64URL = /^[A-Za-z0-9_-]{16,64}$/;

/** URL codificada en el QR: solo el token viaja en la ruta, sin datos sensibles. */
export function urlDeQr(host: string, token: string): string {
  if (!TOKEN_BASE64URL.test(token)) {
    throw new Error("Token QR invalido");
  }
  const url = new URL(host);
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new Error("Host invalido: se requiere http(s)");
  }
  return `${url.origin}/q/${token}`;
}

export function generarQrSvg(host: string, token: string): Promise<string> {
  return QRCode.toString(urlDeQr(host, token), {
    type: "svg",
    errorCorrectionLevel: "M",
    margin: 2,
  });
}
