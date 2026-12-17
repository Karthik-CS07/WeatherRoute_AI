import { useCallback, useRef, useState } from 'react';
import { assessRouteRisk } from '../services/api';

/**
 * Manages vehicle/load profile selection and route risk assessment state per route_id.
 */
export function useRouteRisk() {
  const [loadProfile, setLoadProfile] = useState('STANDARD_TRUCK');
  const [riskByRoute, setRiskByRoute] = useState({});
  const resetEpochRef = useRef(0);
  const requestIdByRouteRef = useRef({});

  const runRiskAssessment = async (
    routeId,
    checkpoints,
    profileOverride = null,
    journeyContext = null
  ) => {
    if (!routeId || !Array.isArray(checkpoints) || checkpoints.length === 0) {
      return;
    }
    if (riskByRoute?.[routeId]?.status === 'loading') {
      return;
    }

    const activeProfile = profileOverride || loadProfile;
    const epoch = resetEpochRef.current;
    const reqId = (requestIdByRouteRef.current[routeId] || 0) + 1;
    requestIdByRouteRef.current[routeId] = reqId;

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

      if (epoch !== resetEpochRef.current || requestIdByRouteRef.current[routeId] !== reqId) {
        return;
      }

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
      if (epoch !== resetEpochRef.current || requestIdByRouteRef.current[routeId] !== reqId) {
        return;
      }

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

  const setRouteRiskLoaded = useCallback((routeId, data, profileUsed) => {
    setRiskByRoute((prev) => ({
      ...prev,
      [routeId]: { status: 'loaded', data, error: null, profileUsed },
    }));
  }, []);

  const resetRisk = useCallback(() => {
    resetEpochRef.current += 1;
    requestIdByRouteRef.current = {};
    setRiskByRoute({});
  }, []);

  const hydrateRisk = useCallback(
    ({ loadProfile: nextProfile = 'STANDARD_TRUCK', riskByRoute: nextRisk = {} } = {}) => {
      resetEpochRef.current += 1;
      requestIdByRouteRef.current = {};
      setLoadProfile(nextProfile || 'STANDARD_TRUCK');
      setRiskByRoute(nextRisk && typeof nextRisk === 'object' ? nextRisk : {});
    },
    []
  );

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
