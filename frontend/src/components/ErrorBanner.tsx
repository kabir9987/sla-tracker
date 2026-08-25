export function ErrorBanner({ message, code }: { message: string; code?: string }) {
  return (
    <div className="error-banner" role="alert">
      {code ? <strong>{code}: </strong> : null}
      {message}
    </div>
  );
}
