import { useEffect, useState } from "react";
import QRCode from "qrcode";

interface Props {
  value: string;
  size?: number;
  label?: string;
}

export function QrCode({ value, size = 200, label }: Props) {
  const [svg, setSvg] = useState<string>("");

  useEffect(() => {
    let cancelled = false;
    QRCode.toString(value, {
      type: "svg",
      width: size,
      margin: 1,
      color: { dark: "#12091f", light: "#ffffff" },
    })
      .then((markup) => {
        if (!cancelled) setSvg(markup);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [value, size]);

  if (!svg) return null;

  return (
    <div
      className="qr-box"
      style={{ width: size, height: size }}
      role="img"
      aria-label={label ?? value}
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
