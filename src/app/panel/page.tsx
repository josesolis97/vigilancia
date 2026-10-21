import Link from "next/link";

export default function PaginaPanel() {
  return (
    <main>
      <h1>Panel</h1>
      <nav>
        <Link href="/panel/objetivos">Objetivos</Link>
      </nav>
    </main>
  );
}
