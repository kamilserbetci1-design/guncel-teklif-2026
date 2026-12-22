import { notFound, redirect } from 'next/navigation';

export default function ProposalItemNotesPage({ params }: {
  params: { brand: string; proposalId: string; itemId: string };
}) {
  if (params.brand !== 'mutpro') notFound();

  redirect(`/mutpro/teklif/yeni?id=${encodeURIComponent(params.proposalId)}`);
}
