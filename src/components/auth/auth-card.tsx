import type { ReactNode } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function AuthCard({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <Card className="shadow-lift">
      <CardHeader className="p-7 pb-0">
        <CardTitle className="text-2xl tracking-tight">{title}</CardTitle>
        {description ? <CardDescription className="mt-2">{description}</CardDescription> : null}
      </CardHeader>
      <CardContent className="p-7">{children}</CardContent>
    </Card>
  );
}
