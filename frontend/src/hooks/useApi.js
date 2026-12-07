import { useEffect } from 'react';
import axios from 'axios';
import { useNavigate } from 'react-router-dom';

const api = axios.create({
  baseURL: 'http://localhost:3001/api',
});

let onUnauthorized = null;

api.interceptors.request.use((config) => {
  const token = localStorage.getItem('token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response && error.response.status === 401) {
      localStorage.removeItem('token');
      localStorage.removeItem('walletAddress');
      if (onUnauthorized) {
        onUnauthorized();
      }
    }
    return Promise.reject(error);
  }
);

export function useApi() {
  const navigate = useNavigate();

  useEffect(() => {
    const handler = () => navigate('/');
    onUnauthorized = handler;
    return () => {
      if (onUnauthorized === handler) {
        onUnauthorized = null;
      }
    };
  }, [navigate]);

  return api;
}