import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { ToolWorkspace } from '@/components/ToolWorkspace';
import { getTool, TOOLS } from '@/lib/tools';

type Params = { params: Promise<{ slug: string }> };

export function generateStaticParams() {
  // A de impressão tem página própria; gerar /imprimir aqui colidiria com ela.
  return TOOLS.filter((tool) => !tool.rota).map((tool) => ({ slug: tool.slug }));
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { slug } = await params;
  return { title: getTool(slug)?.name ?? 'Ferramenta', robots: { index: false, follow: false } };
}

export default async function AppToolPage({ params }: Params) {
  const { slug } = await params;
  const tool = getTool(slug);
  if (!tool) notFound();

  return <ToolWorkspace tool={tool} />;
}
