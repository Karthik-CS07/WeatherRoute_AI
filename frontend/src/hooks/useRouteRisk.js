import { useCallback, useState } from 'react';
import { assessRouteRisk } from '../services/api';

/**
 * Manages vehicle/load profile selection and route risk assessment state per route_id.
 */
export function useRouteRisk() {
  const [loadProfile, setLoadProfile] = useState('STANDARD_TRUCK');
  const [riskByRoute, setRiskByRoute] = useState({});

  const runRiskAssessment = async (
    routeId,
    checkpoints,
    profileOverride = null,
    journeyContext = null
  ) => {
    if (!routeId || !Array.isArray(checkpoints) || checkpoints.length === 0) {
      return;
    }

    const activeProfile = profileOverride || loadProfile;

    setRiskByRoute((prev) => ({
      ...prev,
      [routeId]: {
        status: 'loading',
        data: prev[routeId]?.data || null,
        error: null,
        profileUsed: activeProfile,
      },
    }));

    try {
      const data = await assessRouteRisk({
        routeId,
        checkpoints,
        loadProfile: activeProfile,
        ...(journeyContext || {}),
      });

      setRiskByRoute((prev) => ({
        ...prev,
        [routeId]: {
          status: 'loaded',
          data,
          error: null,
          profileUsed: activeProfile,
        },
      }));
    } catch (err) {
      setRiskByRoute((prev) => ({
        ...prev,
        [routeId]: {
          status: 'error',
          data: null,
          error:
            err.message || 'Unable to complete weather risk assessment for this route.',
          profileUsed: activeProfile,
        },
      }));
    }
  };

  const setRouteRiskLoaded = (routeId, data, profileUsed) => {
    setRiskByRoute((prev) => ({
      ...prev,
      [routeId]: { status: 'loaded', data, error: null, profileUsed },
    }));
  };

  const resetRisk = useCallback(() => {
    setRiskByRoute({});
  }, []);

  const hydrateRisk = useCallback(({ loadProfile: nextProfile = 'STANDARD_TRUCK', riskByRoute: nextRisk = {} } = {}) => {
    setLoadProfile(nextProfile || 'STANDARD_TRUCK');
    setRiskByRoute(nextRisk && typeof nextRisk === 'object' ? nextRisk : {});
  }, []);

  return {
    loadProfile,
    setLoadProfile,
    riskByRoute,
    runRiskAssessment,
    setRouteRiskLoaded,
    resetRisk,
    hydrateRisk,
  };
}
