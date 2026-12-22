import { notFound } from 'next/navigation';
import ProposalItemNotesPanel from '@/components/ProposalItemNotesPanel';

export default function ProposalItemNotesPage({ params }: {
  params: { brand: string; proposalId: string; itemId: string };
}) {
  if (params.brand !== 'mutpro') notFound();

  return <ProposalItemNotesPanel key={JSON.stringify([params.proposalId, params.itemId])} proposalId={params.proposalId} itemId={params.itemId} />;
}
