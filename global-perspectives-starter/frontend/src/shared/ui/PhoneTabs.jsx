import Tabs, { tabIds, tabPanelProps } from '@/shared/ui/Tabs.jsx';

export const phoneTabIds = tabIds;
export const phonePanelProps = tabPanelProps;

export default function PhoneTabs(props) {
  return <Tabs variant="phone" {...props} />;
}
