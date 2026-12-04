# 마라탕 이미지

이 폴더에는 [이미지 프롬프트](../../docs/malatang-image-prompts.md)의 PNG 원본 23장과 개별 WebP 75장이 있습니다.

| WebP 경로 | 내용 | 크기 |
| --- | --- | --- |
| `webp/ingredients/<재료 ID>.webp` | 재료판 6장에서 자른 재료 53종 | 512×512 |
| `webp/events/<이벤트 ID>.webp` | 가게 사정 5종 (`none`, `tare`, `service`, `wet`, `soldout`) | 512×512 |
| `webp/hints/<힌트 ID>.webp` | 옆에서 보기(`side`), 바닥 들춰보기(`bottom`) | 768×768 |
| `webp/eat/<캐릭터 ID>.webp` | 캐릭터 8종이 마라탕을 먹는 모습 | 1024×1024 |
| `webp/<장면>.webp` | `tile`, `bowl`, `bowl-covered`, `scale`, `result-win`, `result-pay`, `void` | 1024×1024 |

재료 파일명은 [게임의 재료 ID](../../shared/malatang.ts)와 일치합니다. 모든 WebP에는 원본의 투명도가 보존되어 있습니다.
