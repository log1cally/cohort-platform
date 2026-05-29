import { redirect } from 'next/navigation';
import { requireCreator } from '@/lib/auth';
import { CreatorShell, PageHeader } from '@/components/shell';
import { Button } from '@/components/ui/button';
import { Card, CardBody, Badge } from '@/components/ui/card';
import {
  startStripeOnboarding,
  refreshStripeStatus,
  refreshStripeStatusAction,
} from '@/lib/actions/org';

export const dynamic = 'force-dynamic';

export default async function StripeOnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const ctx = await requireCreator();
  const { status } = await searchParams;

  // Coming back from Stripe: re-check status against Stripe, persist it, and
  // if onboarding is complete, jump to the dashboard before rendering the
  // "in progress" UI.
  if (status === 'return' && ctx.org.stripe_account) {
    const result = await refreshStripeStatus();
    if (
      'chargesEnabled' in result &&
      result.detailsSubmitted &&
      result.chargesEnabled
    ) {
      redirect('/dashboard');
    }
  }

  // Cached value from requireCreator — covers the "already onboarded, no
  // ?status param" case (e.g. returning to this URL later).
  if (ctx.org.stripe_onboarded) redirect('/dashboard');

  const { org } = ctx;

  return (
    <CreatorShell orgName={org.name}>
      <PageHeader
        title="Set up payments"
        description="Connect Stripe so you can charge for cohorts. Test mode only."
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardBody className="space-y-4">
            <div className="flex items-center gap-3">
              <h2 className="font-medium">{org.name}</h2>
              <Badge variant={org.stripe_account ? 'info' : 'neutral'}>
                {org.stripe_account ? 'In progress' : 'Not started'}
              </Badge>
            </div>

            <ul className="text-sm space-y-2">
              <Row
                label="Stripe account created"
                ok={Boolean(org.stripe_account)}
              />
              <Row label="Onboarding complete" ok={org.stripe_onboarded} />
            </ul>

            <div className="flex gap-2 pt-2">
              <form action={startStripeOnboarding}>
                <Button type="submit">
                  {org.stripe_account
                    ? 'Continue onboarding'
                    : 'Set up payments'}
                </Button>
              </form>
              {org.stripe_account && (
                <form action={refreshStripeStatusAction}>
                  <Button type="submit" variant="secondary">
                    Refresh status
                  </Button>
                </form>
              )}
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardBody className="text-sm space-y-2 text-neutral-600">
            <p className="font-medium text-neutral-900">What happens next?</p>
            <p>
              Stripe asks for your business details and a bank account. Once
              verified, charges turn on automatically.
            </p>
            <p>
              In test mode you can use Stripe&apos;s test data to complete
              onboarding instantly.
            </p>
          </CardBody>
        </Card>
      </div>
    </CreatorShell>
  );
}

function Row({ label, ok }: { label: string; ok: boolean }) {
  return (
    <li className="flex items-center justify-between">
      <span className="text-neutral-700">{label}</span>
      <span
        className={ok ? 'text-green-600 font-medium' : 'text-neutral-400'}
      >
        {ok ? '✓' : '—'}
      </span>
    </li>
  );
}