import { notFound } from 'next/navigation';
import { MutproJobs } from '@/components/MutproJobs';

export default function JobTrackingPage({ params, searchParams }: {
  params: { brand: string };
  searchParams: { teklif?: string };
}) {
  if (params.brand !== 'mutpro') notFound();
  return <MutproJobs initialProposalId={searchParams.teklif} />;
}
