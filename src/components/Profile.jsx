import React from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { Alert, Container, Tab, Tabs } from 'react-bootstrap';
import ActivityList from './ActivityList';
import IdentityHeader from './IdentityHeader';
import NFTGrid from './NFTGrid';
import OrderList from './OrderList';

const ADDRESS = /^0x[0-9a-fA-F]{40}$/;
const TABS = ['nfts', 'listings', 'offers', 'activity'];

const Profile = () => {
  const { address } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = TABS.includes(searchParams.get('tab')) ? searchParams.get('tab') : 'nfts';

  return (
    <>
      <IdentityHeader address={address} title="Profile" />
      <Container className="mt-3">
        {ADDRESS.test(address) ? (
          // Hanya tab aktif yang dimuat. Ganti tab membuang `page`, yang hanya berlaku untuk satu tab.
          <Tabs
            key={address}
            id="profile-tabs"
            className="mb-4"
            activeKey={tab}
            onSelect={(key) => setSearchParams({ tab: key })}
            transition={false}
            mountOnEnter
            unmountOnExit
          >
            <Tab eventKey="nfts" title="NFTs">
              <NFTGrid params={{ owner: address }} />
            </Tab>
            <Tab eventKey="listings" title="Listings">
              <OrderList kind="listing" offerer={address} />
            </Tab>
            <Tab eventKey="offers" title="Offers">
              <OrderList kind="offer" offerer={address} />
            </Tab>
            <Tab eventKey="activity" title="Activity">
              <ActivityList address={address} />
            </Tab>
          </Tabs>
        ) : (
          <Alert variant="danger">Invalid address</Alert>
        )}
      </Container>
    </>
  );
};

export default Profile;
