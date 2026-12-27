"use client";

import { Component, ReactNode } from "react";

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
}

/**
 * Capte toute erreur de la scène 3D (WebGL indisponible, GPU en liste noire,
 * extension manquante…) pour que l'interface du bureau reste utilisable.
 */
export default class SceneErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  componentDidCatch(error: unknown) {
    console.error("Scène 3D indisponible :", error);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="scene-fallback">
          <div className="scene-fallback-card glass">
            <div className="sfb-title">La scène 3D n&apos;a pas pu démarrer</div>
            <p>
              Votre navigateur ne semble pas prendre en charge WebGL (ou il est
              désactivé). Le reste du bureau des agents reste utilisable :
              statistiques, agents, tâches et journaux.
            </p>
            <p className="sfb-hint">
              Astuce : activez l&apos;accélération matérielle dans les paramètres
              du navigateur, ou essayez avec Chrome / Edge / Firefox à jour.
            </p>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}
