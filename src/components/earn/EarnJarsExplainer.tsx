import { useTranslation } from 'react-i18next'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'
import { Card, CardContent } from '@/components/ui/card'
import { EARN_JARS_EXPLAINER_POINTS } from './earnJarsExplainerPoints'

// JoinBlaket: a short, collapsed explanation of how Earn uses the jars.
export const EarnJarsExplainer = ({ className }: { className?: string }) => {
  const { t } = useTranslation()

  return (
    <Card className={className} data-testid="earn-jars-explainer">
      <CardContent>
        <Accordion type="single" collapsible>
          <AccordionItem value="jars" className="border-b-0">
            <AccordionTrigger className="py-0">{t('earn.jars_explainer.title')}</AccordionTrigger>
            <AccordionContent className="pt-3 pb-0">
              <ul className="text-muted-foreground list-disc space-y-1.5 pl-5 text-sm">
                {EARN_JARS_EXPLAINER_POINTS.map((key) => (
                  <li key={key}>{t(`earn.jars_explainer.${key}`)}</li>
                ))}
              </ul>
            </AccordionContent>
          </AccordionItem>
        </Accordion>
      </CardContent>
    </Card>
  )
}
