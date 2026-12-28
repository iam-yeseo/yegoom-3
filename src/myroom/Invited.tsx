import { Card, Page } from './Page';

/** Somebody has opened the address of a room without being signed in. */
export default function Invited({ onLogin }: { onLogin: () => void }) {
  return <Page title="예굼방">
    <Card title="초대받은 방이 있어요" actions={[{ name: '로그인하기', go: onLogin }]}>로그인하면 초대받은 방으로 바로 가요.<br/>방은 예굼방 플레이어에게만 보여요.</Card>
  </Page>;
}
