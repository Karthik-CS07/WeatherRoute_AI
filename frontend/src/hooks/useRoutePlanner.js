import { useCallback, useRef, useState } from 'react';
import { generateRoutes } from '../services/api';
import { toIsoWithLocalOffset } from '../utils/formatters';

/**
 * Manages route planner form inputs, client validation, API submission, and route results.
 */
export function useRoutePlanner() {
  const [origin, setOrigin] = useState('');
  const [destination, setDestination] = useState('');
  const [departureInput, setDepartureInput] = useState('');
  const [validationError, setValidationError] = useState(null);
  const [apiError, setApiError] = useState(null);
  const [isLoading, setIsLoading] = useState(false);
  const [result, setResult] = useState(null);
  const requestIdRef = useRef(0);

  const validateInputs = () => {
    const trimmedOrigin = origin.trim();
    const trimmedDestination = destination.trim();

    if (!trimmedOrigin) {
      return 'Please enter an origin city or address.';
    }
    if (!trimmedDestination) {
      return 'Please enter a destination city or address.';
    }
    if (trimmedOrigin.toLowerCase() === trimmedDestination.toLowerCase()) {
      return 'Origin and destination must be different locations.';
    }
    if (departureInput.trim() && !toIsoWithLocalOffset(departureInput)) {
      return 'Please enter a valid departure date and time.';
    }
    return null;
  };

  const submitRouteSearch = async (event) => {
    if (event) {
      event.preventDefault();
    }
    if (isLoading) {
      return;
    }

    setApiError(null);
    const clientValidation = validateInputs();
    if (clientValidation) {
      setValidationError(clientValidation);
      return;
    }

    const requestId = ++requestIdRef.current;
    setValidationError(null);
    setIsLoading(true);

    try {
      const departureDatetime = toIsoWithLocalOffset(departureInput);
      const data = await generateRoutes({
        origin: origin.trim(),
        destination: destination.trim(),
        departureDatetime,
      });
      if (requestId !== requestIdRef.current) {
        return;
      }
      setResult(data);
    } catch (err) {
      if (requestId !== requestIdRef.current) {
        return;
      }
      setResult(null);
      setApiError(
        err.message || 'Unable to generate routes. Please check your inputs and try again.'
      );
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  };

  const resetForm = useCallback(() => {
    requestIdRef.current += 1;
    setOrigin('');
    setDestination('');
    setDepartureInput('');
    setValidationError(null);
    setApiError(null);
    setIsLoading(false);
    setResult(null);
  }, []);

  const hydratePlanner = useCallback((snapshot = {}) => {
    requestIdRef.current += 1;
    setOrigin(snapshot.origin || '');
    setDestination(snapshot.destination || '');
    setDepartureInput(snapshot.departure_input || '');
    setValidationError(null);
    setApiError(null);
    setIsLoading(false);
    setResult(snapshot.planner_result || null);
  }, []);

  return {
    origin,
    setOrigin,
    destination,
    setDestination,
    departureInput,
    setDepartureInput,
    validationError,
    apiError,
    isLoading,
    result,
    submitRouteSearch,
    resetForm,
    hydratePlanner,
  };
}
