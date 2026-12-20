import { Navigate, useLocation } from 'react-router';

export default function MapRedirect() {
  const { search, hash } = useLocation();
  return <Navigate to={{ pathname: '/', search, hash }} replace />;
}
