import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getJson } from '../../api/queryFetch';
import { queryKeys } from '../../api/queryKeys';
import { useAuth } from '../../helpers/AuthContent';
import LoadingSpinner from '../../components/loaders/LoadingSpinner';
import SiteTabs from '../../components/tabs/SiteTabs';
import { InlineAlert } from '../../components/trade/TradeFields';
import { fetchReporting, freshnessTimeLabel } from './reporting';
import { SetupConfigPanel } from './SetupConfigPanel';
import { SystemMetricsPanel } from './SystemMetricsPanel';
import type { Stats as StatsResponse, SystemMetrics } from '../../api/types';
import type { ReportingError } from './reporting';

const Stats = () => {
  const { token, username } = useAuth();
  const [showFormulas, setShowFormulas] = useState<Record<string, boolean>>({});

  const summary = useQuery({
    queryKey: [...queryKeys.stats(), 'summary'],
    queryFn: ({ signal }) => getJson<StatsResponse>('/v0/stats', { signal, fallbackMessage: 'Failed to fetch stats' }),
    staleTime: 5 * 60_000,
  });
  const statsData = summary.data;
  const loading = summary.isPending;
  const error = summary.error?.message ?? null;

  // System metrics are expensive, so they only run when asked: the query stays disabled and the button refetches it.
  const metrics = useQuery<SystemMetrics, ReportingError>({
    queryKey: [...queryKeys.stats(), 'metrics', username],
    queryFn: ({ signal }) =>
      fetchReporting<SystemMetrics>('/v0/system/metrics', token, signal, 'Log in to see system stats', 'Failed to fetch system metrics'),
    enabled: false,
    refetchOnReconnect: false,
  });
  const systemMetrics = metrics.data ? { ...metrics.data, freshness: undefined } : null;
  const metricsFreshness = metrics.data?.freshness || null;
  const metricsLoading = metrics.isFetching;
  const metricsError = metrics.error?.message ?? null;
  const metricsLoginRequired = Boolean(metrics.error?.loginRequired);
  const fetchSystemMetrics = () => metrics.refetch();

  const metricsFreshnessLabel = freshnessTimeLabel(metricsFreshness);

  const toggleFormula = (key: string) => {
    setShowFormulas(prev => ({
      ...prev,
      [key]: !prev[key]
    }));
  };

  if (loading) {
    return <LoadingSpinner label='Loading stats' />;
  }

  if (error) {
    return <InlineAlert>Could not load stats. {error}</InlineAlert>;
  }

  const setupConfigContent = <SetupConfigPanel setupConfiguration={statsData?.setupConfiguration} />;

  const systemMetricsContent = (
    <SystemMetricsPanel
      systemMetrics={systemMetrics}
      metricsLoading={metricsLoading}
      metricsError={metricsError}
      metricsLoginRequired={metricsLoginRequired}
      metricsFreshnessLabel={metricsFreshnessLabel}
      showFormulas={showFormulas}
      toggleFormula={toggleFormula}
      fetchSystemMetrics={fetchSystemMetrics}
    />
  );

  const tabs = [
    { label: 'System metrics', content: systemMetricsContent },
    { label: 'Setup', content: setupConfigContent },
  ];

  return (
    <div className='min-w-0 space-y-6'>
      <header className='space-y-1'>
        <h1 className='page-title'>Stats</h1>
        <p className='text-body text-fg-secondary'>System finances and platform settings.</p>
      </header>
      <SiteTabs tabs={tabs} defaultTab='System metrics' label='Stats sections' />
    </div>
  );
};

export default Stats;
