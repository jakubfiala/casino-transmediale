type Props = {
  snippet: string
  width?: number
  height?: number
}

export default function Ad({ snippet, width = 300, height = 250 }: Props) {
  return (
    <iframe
      title="Advertisement"
      srcDoc={`<!doctype html><body style="margin:0">${snippet}</body>`}
      width={width}
      height={height}
      sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
      style={{ border: 0, margin: "3rem auto" }}
    />
  );
}
