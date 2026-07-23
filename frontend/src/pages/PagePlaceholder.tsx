/**
 * Shared empty-state used by all four placeholder pages.
 * Students replace their page's content entirely — this component
 * can be deleted once all pages are implemented.
 */
import { Box, Card, CardContent, Chip, Typography } from '@mui/material'

interface Props {
  title: string
  owner: string
  planFile: string
  description: string
}

export default function PagePlaceholder({ title, owner, planFile, description }: Props) {
  return (
    <Box sx={{ maxWidth: 720, mx: 'auto', mt: 8 }}>
      <Chip label={owner} color="primary" sx={{ mb: 2, color: '#fff' }} />
      <Typography variant="h2" gutterBottom>
        {title}
      </Typography>
      <Card sx={{ mt: 3, backgroundColor: '#f4f4f4', border: 'none' }}>
        <CardContent sx={{ p: 4 }}>
          <Typography variant="body1" sx={{ mb: 2 }}>
            {description}
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Not implemented yet. Implementation plan: <code>{planFile}</code>
          </Typography>
        </CardContent>
      </Card>
    </Box>
  )
}
