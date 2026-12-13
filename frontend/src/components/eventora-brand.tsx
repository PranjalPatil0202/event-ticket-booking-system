import { Link } from "react-router-dom";

export function eventoraAsset(path: string) {
  return import.meta.env.BASE_URL + "eventora/" + path;
}

export function Brand({ to = "/", light = false }: { to?: string; light?: boolean }) {
  return <Link className={`brand${light ? " brand--light" : ""}`} to={to}>
    <img src={eventoraAsset("brand/logo-mark.svg")} width="36" height="36" alt="" />Eventora
  </Link>;
}
