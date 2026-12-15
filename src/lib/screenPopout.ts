export function openScreenPopoutWindow(
  stream: MediaStream,
  streamerHandle: string,
): Window | null {
  const popout = window.open(
    '',
    'squad-screen-popout',
    'width=960,height=540,menubar=no,toolbar=no,location=no,status=no',
  );
  if (!popout) {
    return null;
  }

  const doc = popout.document;
  doc.open();
  doc.write(`<!doctype html>
<html lang="ru">
<head>
  <meta charset="utf-8" />
  <title>SQUAD_NET // Демонстрация @${streamerHandle.replace(/[<>&"']/g, '')}</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 100%; height: 100%; background: #09090B; color: #F4F4F5; font-family: Consolas, monospace; overflow: hidden; display: flex; flex-direction: column; }
    .bar { display: flex; align-items: center; justify-content: space-between; padding: 6px 12px; background: #18181B; border-bottom: 1px solid #2E2E34; font-size: 11px; }
    .badge { color: #84CC16; font-weight: 700; }
    .wrap { flex: 1; display: flex; align-items: center; justify-content: center; min-height: 0; background: #000; }
    video { width: 100%; height: 100%; object-fit: contain; }
  </style>
</head>
<body>
  <div class="bar">
    <span class="badge">[LIVE] ДЕМОНСТРАЦИЯ ЭКРАНА // @${streamerHandle.replace(/[<>&"']/g, '')}</span>
    <span style="color:#71717A;">SQUAD_NET</span>
  </div>
  <div class="wrap">
    <video id="popout-video" autoplay playsinline></video>
  </div>
</body>
</html>`);
  doc.close();

  const videoEl = doc.getElementById('popout-video') as HTMLVideoElement | null;
  if (videoEl) {
    videoEl.srcObject = stream;
    void videoEl.play().catch(() => {});
  }

  return popout;
}
