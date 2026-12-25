// 게시글에 넣을 사진을 이 기기에서 줄입니다. 새로 그려서 저장하므로 찍은 위치와 기기 정보도 지워집니다.
export const MAX = 3; // 글 하나에 넣는 사진 수. firestore.rules와 같아야 합니다.
const INPUT = 20 * 1024 * 1024; // 고를 수 있는 원본 크기
const LIMIT = 250000; // 저장하는 크기(바이트). firestore.rules와 같아야 합니다.

// 목록에 보일 작은 사진(가운데를 네모로 자름). 글과 함께 저장하므로 아주 작게 만듭니다. 8000바이트는 firestore.rules와 같아야 합니다.
export async function tiny(file) {
  const img = await createImageBitmap(file), side = Math.min(img.width, img.height), canvas = document.createElement('canvas');
  try {
    for (const size of [128, 96, 64]) {
      canvas.width = canvas.height = size;
      const pen = canvas.getContext('2d');
      pen.imageSmoothingQuality = 'high';
      pen.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, size, size);
      const blob = await new Promise((ok) => { canvas.toBlob(ok, 'image/jpeg', 0.7); });
      if (blob && blob.size <= 8000) return new Uint8Array(await blob.arrayBuffer());
    }
  } finally { img.close(); }
  return undefined;
}

// 화질과 넓이를 조금씩 낮추면서 정한 크기 아래로 내려갈 때까지 줄입니다. 넓이로 줄여야 세로로 긴 캡처도 읽을 수 있습니다.
export async function shrink(file) {
  if (file.size > INPUT) throw new Error('photoBig');
  let img;
  try { img = await createImageBitmap(file); } catch { throw new Error('photoType'); }
  try {
    const canvas = document.createElement('canvas'), pen = canvas.getContext('2d');
    for (const area of [16e5, 1e6, 6e5, 3e5]) {
      const scale = Math.min(1, Math.sqrt(area / (img.width * img.height)));
      canvas.width = Math.max(1, Math.round(img.width * scale));
      canvas.height = Math.max(1, Math.round(img.height * scale));
      pen.fillStyle = '#ffffff'; // 투명한 곳이 검게 나오지 않게 합니다.
      pen.fillRect(0, 0, canvas.width, canvas.height);
      pen.imageSmoothingQuality = 'high';
      pen.drawImage(img, 0, 0, canvas.width, canvas.height);
      for (const quality of [0.8, 0.7, 0.6, 0.5]) {
        const blob = await new Promise((ok) => { canvas.toBlob(ok, 'image/jpeg', quality); });
        if (blob && blob.size <= LIMIT) return blob;
      }
    }
  } finally { img.close(); }
  throw new Error('photoType');
}
