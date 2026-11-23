import Link from 'next/link';
export function LogoutButton(){return <div className="flex gap-3 text-sm"><Link href="/admin/live" target="_blank" className="text-tide">분석 로그</Link><Link href="/" target="_blank" className="text-tide">도시 열기</Link></div>}
